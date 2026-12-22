"""Pre-deploy step for hosted environments: migrate, then optionally load the demo seed.

Run from the repository root (the API image's /app):  python -m infra.db.deploy
MERIDIAN_SEED=true loads the demo org, agent and sessions (idempotent).
"""

from __future__ import annotations

import os

from alembic import command
from alembic.config import Config

from infra.db.seed import seed


def main() -> None:
    command.upgrade(Config("infra/db/alembic.ini"), "head")
    if os.environ.get("MERIDIAN_SEED", "false").strip().lower() in {"1", "true", "yes"}:
        seed()
    else:
        print("MERIDIAN_SEED not set; skipping demo seed.")


if __name__ == "__main__":
    main()
