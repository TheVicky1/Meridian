"""Offline Alembic migration and seed builder verification tests."""

import subprocess
import sys
from pathlib import Path

from infra.db.seed import build_sample_cassette


def test_alembic_offline_upgrade_and_downgrade_sql() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    alembic_ini = repo_root / "infra" / "db" / "alembic.ini"

    up = subprocess.run(
        [sys.executable, "-m", "alembic", "-c", str(alembic_ini), "upgrade", "head", "--sql"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=True,
    )
    for table in [
        "organizations",
        "agents",
        "encrypted_provider_keys",
        "sessions",
        "fingerprints",
        "behaviour_rules",
        "drift_alarms",
        "replay_jobs",
        "usage_ledger",
        "audit_logs",
    ]:
        assert f"CREATE TABLE {table}" in up.stdout

    down = subprocess.run(
        [sys.executable, "-m", "alembic", "-c", str(alembic_ini), "downgrade", "head:base", "--sql"],
        cwd=repo_root,
        capture_output=True,
        text=True,
        check=True,
    )
    assert "DROP TABLE IF EXISTS organizations" in down.stdout


def test_seed_cassette_builder() -> None:
    cassette, vector = build_sample_cassette("ag_demo", 1)
    assert cassette.cassette_version == "1.0"
    assert len(cassette.steps) == 6
    assert vector.tool_sequence == ["read_file", "edit_file", "run_tests"]
    assert vector.radar is not None
