"""Tests for MRD-A07: Public Weather Report, Alarm Acknowledge/Resolve, and Deprecation Radar."""

from __future__ import annotations

import json
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_weather_db(tmp_path) -> tuple[Engine, str, str]:
    db_file = tmp_path / "weather_test.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = str(uuid4())
    agent_id = str(uuid4())
    alarm_id = str(uuid4())

    with engine.begin() as conn:
        conn.execute(
            text("CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL DEFAULT 'pro')")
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
                    max_daily_canary_spend_usd REAL NOT NULL DEFAULT 2.00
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
                    stack_snapshot TEXT NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE drift_alarms (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    confidence_pct REAL NOT NULL,
                    p_value REAL NOT NULL,
                    e_value REAL NOT NULL,
                    radar_diff TEXT NOT NULL,
                    bisect_attribution TEXT,
                    evidence_pack TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'open',
                    started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text("INSERT INTO organizations (id, name, plan) VALUES (:id, 'Pro Org', 'pro')"),
            {"id": org_id},
        )
        conn.execute(
            text(
                "INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider) VALUES (:id, :org_id, 'code-fixer-v2', 'h2', 'anthropic')"
            ),
            {"id": agent_id, "org_id": org_id},
        )
        conn.execute(
            text("INSERT INTO sessions (id, agent_id, stack_snapshot) VALUES (:id, :agent_id, :snap)"),
            {
                "id": str(uuid4()),
                "agent_id": agent_id,
                "snap": json.dumps({"model_id": "gpt-4o", "provider": "openai"}),
            },
        )
        conn.execute(
            text(
                """
                INSERT INTO drift_alarms (id, agent_id, severity, confidence_pct, p_value, e_value, radar_diff, evidence_pack, status)
                VALUES (:id, :agent_id, 'critical', 99.2, 0.004, 48.5, :diff, :pack, 'open')
                """
            ),
            {
                "id": alarm_id,
                "agent_id": agent_id,
                "diff": json.dumps({"summary": "Thinking length down 68%"}),
                "pack": json.dumps({"hmac": "sha256:xyz"}),
            },
        )

    return engine, agent_id, alarm_id


@pytest.mark.asyncio
async def test_public_weather_alarm_lifecycle_and_deprecations(tmp_path) -> None:
    engine, agent_id, alarm_id = _setup_weather_db(tmp_path)
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # 1. Public weather endpoint works unauthenticated
        w = await client.get("/v1/public/weather")
        assert w.status_code == 200
        w_json = w.json()
        assert len(w_json["models"]) == 3
        assert len(w_json["timeline_24h"]) == 7
        assert w_json["systemic_banner"]["active"] is True

        # 2. Acknowledge & resolve alarm
        ack = await client.patch(
            f"/v1/agents/{agent_id}/alarms/{alarm_id}",
            json={"status": "acknowledged"},
        )
        assert ack.status_code == 200
        assert ack.json()["status"] == "acknowledged"

        res = await client.patch(
            f"/v1/agents/{agent_id}/alarms/{alarm_id}",
            json={"status": "resolved"},
        )
        assert res.status_code == 200
        assert res.json()["status"] == "resolved"

        # 3. Deprecation radar cross-references gpt-4o session
        dep = await client.get(f"/v1/agents/{agent_id}/deprecations")
        assert dep.status_code == 200
        items = dep.json()
        gpt4o = next(item for item in items if item["model_id"] == "gpt-4o")
        assert gpt4o["affected_sessions"] == 1
        assert gpt4o["recommended_replacement"] == "gpt-5.2"
