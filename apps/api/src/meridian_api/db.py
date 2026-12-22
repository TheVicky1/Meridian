"""SQLAlchemy database engine and connectivity helpers."""

from __future__ import annotations

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine


def psycopg_url(url: str) -> str:
    """Use psycopg 3 for plain postgres:// and postgresql:// URLs.

    Managed Postgres hosts (Render, Heroku, Railway) hand out those schemes; SQLAlchemy
    maps them to psycopg2, which Meridian does not install.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def create_db_engine(database_url: str) -> Engine:
    """Create a pooled SQLAlchemy engine."""
    return create_engine(psycopg_url(database_url), pool_pre_ping=True)


def check_db_health(engine: Engine) -> bool:
    """Execute SELECT 1 to verify database connectivity."""
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False
