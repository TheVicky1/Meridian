"""Background worker runtime entrypoint (`python -m meridian_worker`)."""

from __future__ import annotations

import logging
import os
import signal
import time
from datetime import datetime, timezone
from pathlib import Path

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import create_engine

from meridian_worker.ingestion.reaper import purge_expired_sessions
from meridian_worker.pipeline import detect_drift_for_agents, fingerprint_pending_sessions

logger = logging.getLogger("meridian.worker")
DEFAULT_DATABASE_URL = "postgresql+psycopg://meridian:meridian@localhost:5432/meridian"
# Touched every HEARTBEAT_S by the scheduler; the container healthcheck reads its mtime.
HEARTBEAT_FILE = Path(os.environ.get("MERIDIAN_WORKER_HEARTBEAT", "/tmp/meridian-worker-heartbeat"))
HEARTBEAT_S = 30



def psycopg_url(url: str) -> str:
    """Use psycopg 3 for plain postgres:// and postgresql:// URLs.

    Managed Postgres hosts (Render, Heroku, Railway) hand out those schemes; SQLAlchemy
    maps them to psycopg2, which Meridian does not install.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url

def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def build_worker_scheduler(database_url: str | None = None) -> BackgroundScheduler:
    """Create the APScheduler that runs the live detection loop and maintenance jobs.

    - fingerprint: stitch idle recorded sessions, extract fingerprints, check rules
    - drift: per-agent drift test against the baseline, raising drift_alarms
    - ttl_reaper: delete sessions past their plan retention
    - heartbeat: liveness signal for the container healthcheck
    """
    db_url = database_url or os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
    engine = create_engine(psycopg_url(db_url), pool_pre_ping=True, hide_parameters=True)
    idle_s = _env_int("MERIDIAN_SESSION_IDLE_S", 120)

    scheduler = BackgroundScheduler(
        timezone="UTC",
        job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 60},
    )

    def _guarded(name: str, fn):  # type: ignore[no-untyped-def]
        def _run() -> None:
            try:
                fn()
            except Exception as exc:
                logger.warning("%s job failed (will retry next cycle): %s", name, type(exc).__name__)

        return _run

    def _ttl_reaper_job() -> None:
        deleted = purge_expired_sessions(engine)
        if deleted:
            logger.info("TTL Reaper purged %d expired sessions.", deleted)

    def _heartbeat() -> None:
        HEARTBEAT_FILE.touch()

    now = datetime.now(timezone.utc)
    scheduler.add_job(
        _guarded("fingerprint", lambda: fingerprint_pending_sessions(engine, idle_seconds=idle_s)),
        "interval",
        seconds=_env_int("MERIDIAN_FINGERPRINT_INTERVAL_S", 30),
        id="meridian_fingerprint",
        name="fingerprint",
        next_run_time=now,
    )
    scheduler.add_job(
        _guarded("drift", lambda: detect_drift_for_agents(engine)),
        "interval",
        seconds=_env_int("MERIDIAN_DRIFT_INTERVAL_S", 900),
        id="meridian_drift",
        name="drift",
        next_run_time=now,
    )
    scheduler.add_job(
        _guarded("ttl_reaper", _ttl_reaper_job),
        "interval",
        minutes=60,
        id="meridian_ttl_reaper",
        name="ttl_reaper",
        next_run_time=now,
    )
    scheduler.add_job(
        _heartbeat,
        "interval",
        seconds=HEARTBEAT_S,
        id="meridian_heartbeat",
        name="heartbeat",
        next_run_time=now,
    )
    return scheduler


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    # APScheduler logs every job run at INFO (every few seconds); keep warnings only.
    logging.getLogger("apscheduler").setLevel(logging.WARNING)
    scheduler = build_worker_scheduler()
    scheduler.start()
    logger.info("Meridian worker started (APScheduler active).")

    stop = False

    def _handle_sig(*_: object) -> None:
        nonlocal stop
        stop = True

    signal.signal(signal.SIGINT, _handle_sig)
    signal.signal(signal.SIGTERM, _handle_sig)
    try:
        while not stop:
            time.sleep(1.0)
    finally:
        scheduler.shutdown(wait=False)
        logger.info("Meridian worker stopped cleanly.")


if __name__ == "__main__":
    main()
