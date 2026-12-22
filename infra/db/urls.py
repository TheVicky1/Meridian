"""Database URL helpers shared by the migrations and the seed script."""

from __future__ import annotations


def psycopg_url(url: str) -> str:
    """Use psycopg 3 for plain postgres:// and postgresql:// URLs.

    Managed Postgres hosts (Render, Heroku, Railway) hand out those schemes; SQLAlchemy
    maps them to psycopg2, which Meridian does not install.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url
