"""SQLAlchemy database engine and connectivity helpers."""

from __future__ import annotations

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine


def create_db_engine(database_url: str) -> Engine:
    """Create a pooled SQLAlchemy engine."""
    return create_engine(database_url, pool_pre_ping=True)


def check_db_health(engine: Engine) -> bool:
    """Execute SELECT 1 to verify database connectivity."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
