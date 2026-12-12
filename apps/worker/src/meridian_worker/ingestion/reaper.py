"""Storage TTL Reaper (MRD-V13): enforces plan-based session retention policies."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import text
from sqlalchemy.engine import Engine


def purge_expired_sessions(
    engine: Engine,
    *,
    as_of: datetime | None = None,
    batch_size: int = 500,
) -> int:
    """Delete expired sessions (cascading to fingerprints) in bounded batches."""
    cutoff_dt = as_of or datetime.now(timezone.utc)
    cutoff: datetime | str = (
        cutoff_dt if engine.dialect.name == "postgresql" else cutoff_dt.isoformat()
    )
    total_deleted = 0

    # One short transaction per batch: a large backlog must not become a single
    # long-running transaction that holds locks and bloats WAL.
    while True:
        with engine.begin() as conn:
            result = conn.execute(
                text(
                    """
                    DELETE FROM sessions
                    WHERE id IN (
                        SELECT id FROM sessions
                        WHERE expires_at < :cutoff
                        ORDER BY expires_at ASC
                        LIMIT :batch_size
                    )
                    """
                ),
                {"cutoff": cutoff, "batch_size": batch_size},
            )
        deleted = result.rowcount or 0
        total_deleted += deleted
        if deleted < batch_size:
            break

    return total_deleted
