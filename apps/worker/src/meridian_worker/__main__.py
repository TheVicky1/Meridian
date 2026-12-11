"""Background worker runtime entrypoint (`python -m meridian_worker`)."""

from __future__ import annotations

import logging
import os
import signal
import time

from apscheduler.schedulers.background import BackgroundScheduler
from sqlalchemy import create_engine

from meridian_worker.ingestion.reaper import purge_expired_sessions

logger = logging.getLogger("meridian.worker")
DEFAULT_DATABASE_URL = "postgresql+psycopg://meridian:meridian@localhost:5432/meridian"


def build_worker_scheduler(database_url: str | None = None) -> BackgroundScheduler:
    """Create APScheduler running periodic TTL reaper and background maintenance jobs."""
    db_url = database_url or os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL)
    engine = create_engine(db_url, pool_pre_ping=True)

    scheduler = BackgroundScheduler(timezone="UTC")

    def _ttl_reaper_job() -> None:
        try:
            deleted = purge_expired_sessions(engine)
            if deleted:
                logger.info("TTL Reaper purged %d expired sessions.", deleted)
        except Exception as exc:
            logger.warning("TTL Reaper failed (will retry next cycle): %s", exc)

    scheduler.add_job(_ttl_reaper_job, "interval", minutes=60, id="meridian_ttl_reaper")
    return scheduler


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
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
