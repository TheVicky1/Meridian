"""Integration tests for MRD-A04: Sessions, 8-Axis Fingerprint & Behaviour Rules REST API."""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_seeded_db(tmp_path) -> tuple[Engine, str]:
    db_file = tmp_path / "sessions_test.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = str(uuid4())
    agent_id = str(uuid4())
    expires_at = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()

    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE organizations (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    plan TEXT NOT NULL DEFAULT 'pro',
                    retention_days INT NOT NULL DEFAULT 30,
                    max_agents INT NOT NULL DEFAULT 5,
                    monthly_replay_limit INT NOT NULL DEFAULT 500
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE agents (
                    id TEXT PRIMARY KEY,
                    org_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    ingestion_token_hash TEXT NOT NULL UNIQUE,
                    default_provider TEXT NOT NULL,
                    circuit_breaker_enabled BOOLEAN NOT NULL DEFAULT 0,
                    circuit_breaker_state TEXT NOT NULL DEFAULT 'CLOSED',
                    fallback_route TEXT,
                    canary_rollout_pct INT NOT NULL DEFAULT 0,
                    max_daily_canary_spend_usd REAL NOT NULL DEFAULT 2.00,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE sessions (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    external_session_id TEXT,
                    stack_snapshot TEXT NOT NULL,
                    cassette TEXT NOT NULL,
                    is_golden BOOLEAN NOT NULL DEFAULT 0,
                    expires_at TEXT NOT NULL,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE fingerprints (
                    id TEXT PRIMARY KEY,
                    session_id TEXT NOT NULL,
                    agent_id TEXT NOT NULL,
                    vector TEXT NOT NULL,
                    rule_violations TEXT NOT NULL DEFAULT '[]',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE behaviour_rules (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    rule_spec TEXT NOT NULL,
                    source TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'active',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )

        conn.execute(
            text("INSERT INTO organizations (id, name) VALUES (:id, 'Meridian Dev Org')"),
            {"id": org_id},
        )
        conn.execute(
            text(
                "INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider) VALUES (:id, :org_id, 'code-fixer-v2', 'hash_seed', 'anthropic')"
            ),
            {"id": agent_id, "org_id": org_id},
        )
        conn.execute(
            text(
                """
                INSERT INTO behaviour_rules (id, agent_id, name, rule_spec, source, status)
                VALUES (:id, :agent_id, 'Read before edit', :spec, 'auto_mined', 'suggested')
                """
            ),
            {
                "id": str(uuid4()),
                "agent_id": agent_id,
                "spec": json.dumps({"type": "precedes", "first": "read_file", "second": "edit_file"}),
            },
        )

        base_time = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
        for idx in range(1, 11):
            sess_id = str(uuid4())
            created = (base_time + timedelta(minutes=idx)).isoformat()
            snap = {"model_id": "claude-sonnet-4-6", "provider": "anthropic", "reasoning_effort": "high"}
            cassette = {
                "schema_version": "1.0",
                "session_id": f"sess_seed_{idx:03d}",
                "agent_id": agent_id,
                "stack_snapshot": snap,
                "steps": [
                    {"step_index": 0, "role": "user", "content": f"Fix bug #{idx}"},
                    {"step_index": 1, "role": "assistant", "thinking_tokens": 1800, "tool_calls": [{"name": "read_file"}]},
                ],
            }
            # Simulate drift in the last 2 sessions (thinking_length & file_reads_per_edit drop)
            is_drifted = idx >= 9
            vector = {
                "radar": {
                    "file_reads_per_edit": 0.3 if is_drifted else 1.0,
                    "thinking_length": 0.3 if is_drifted else 1.0,
                    "tests_run_before_done": 1.0,
                    "checks_before_write_actions": 1.0,
                    "steps_per_task": 0.8 if is_drifted else 1.0,
                    "cost_per_task": 1.0,
                    "refusal_rate": 1.0,
                    "latency": 1.0,
                }
            }
            violations = (
                [{"rule_name": "Read before edit", "step_index": 1}] if is_drifted else []
            )
            conn.execute(
                text(
                    """
                    INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at, created_at)
                    VALUES (:id, :agent_id, :ext_id, :snap, :cassette, :is_golden, :expires_at, :created_at)
                    """
                ),
                {
                    "id": sess_id,
                    "agent_id": agent_id,
                    "ext_id": f"sess_seed_{idx:03d}",
                    "snap": json.dumps(snap),
                    "cassette": json.dumps(cassette),
                    "is_golden": idx <= 5,
                    "expires_at": expires_at,
                    "created_at": created,
                },
            )
            conn.execute(
                text(
                    """
                    INSERT INTO fingerprints (id, session_id, agent_id, vector, rule_violations, created_at)
                    VALUES (:id, :session_id, :agent_id, :vector, :violations, :created_at)
                    """
                ),
                {
                    "id": str(uuid4()),
                    "session_id": sess_id,
                    "agent_id": agent_id,
                    "vector": json.dumps(vector),
                    "violations": json.dumps(violations),
                    "created_at": created,
                },
            )

    return engine, agent_id


@pytest.mark.asyncio
async def test_sessions_pagination_and_detail(tmp_path) -> None:
    engine, agent_id = _setup_seeded_db(tmp_path)
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        r1 = await client.get(f"/v1/agents/{agent_id}/sessions?page=1&page_size=4")
        assert r1.status_code == 200
        body = r1.json()
        assert body["total"] == 10
        assert body["page"] == 1
        assert body["page_size"] == 4
        assert body["has_next"] is True
        assert len(body["items"]) == 4

        first_session_id = body["items"][0]["id"]
        detail = await client.get(f"/v1/sessions/{first_session_id}")
        assert detail.status_code == 200
        detail_json = detail.json()
        assert len(detail_json["cassette"]["steps"]) == 2
        assert detail_json["stack_snapshot"]["model_id"] == "claude-sonnet-4-6"

        golden = await client.get(f"/v1/agents/{agent_id}/sessions?is_golden=true")
        assert golden.status_code == 200
        assert golden.json()["total"] == 5

        missing = await client.get(f"/v1/sessions/{uuid4()}")
        assert missing.status_code == 404


@pytest.mark.asyncio
async def test_fingerprint_radar_and_rules_lifecycle(tmp_path) -> None:
    engine, agent_id = _setup_seeded_db(tmp_path)
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        fp = await client.get(f"/v1/agents/{agent_id}/fingerprint?window=2")
        assert fp.status_code == 200
        fp_json = fp.json()
        assert fp_json["sample_count"] == 10
        assert fp_json["golden_set_count"] == 5
        assert fp_json["baseline_radar_8_axis"]["file_reads_per_edit"] == 1.0
        assert fp_json["radar_8_axis"]["file_reads_per_edit"] == 0.3
        assert fp_json["radar_8_axis"]["thinking_length"] == 0.3
        assert fp_json["rule_violations"]["total_violations"] == 2
        assert fp_json["rule_violations"]["by_rule"]["Read before edit"] == 2

        # List suggested auto_mined rule and approve it
        rules_res = await client.get(f"/v1/agents/{agent_id}/rules?status=suggested")
        assert rules_res.status_code == 200
        rules = rules_res.json()
        assert len(rules) == 1
        rule_id = rules[0]["id"]
        assert rules[0]["source"] == "auto_mined"

        approved = await client.patch(
            f"/v1/agents/{agent_id}/rules/{rule_id}",
            json={"status": "active"},
        )
        assert approved.status_code == 200
        assert approved.json()["status"] == "active"

        # Create manual rule
        created = await client.post(
            f"/v1/agents/{agent_id}/rules",
            json={
                "name": "Min 3 reads before edit",
                "rule_spec": {"type": "min_reads_before_edit", "min_reads": 3},
            },
        )
        assert created.status_code == 201
        assert created.json()["source"] == "manual"
        assert created.json()["status"] == "active"

        # Invalid rule_spec type rejected
        bad = await client.post(
            f"/v1/agents/{agent_id}/rules",
            json={"name": "Bad rule", "rule_spec": {"type": "unsupported_type"}},
        )
        assert bad.status_code == 422
