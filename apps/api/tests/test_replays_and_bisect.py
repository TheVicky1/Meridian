"""Tests for MRD-A08: Replay Lab, Attack Lab, Stack Bisect & Signed Evidence Pack API."""

from __future__ import annotations

import json
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_replay_db(
    tmp_path,
    *,
    plan: str = "pro",
    monthly_replay_limit: int = 500,
    max_daily_canary_spend_usd: float = 2.0,
) -> tuple[Engine, str, str]:
    db_file = tmp_path / f"replay_{plan}.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = str(uuid4())
    agent_id = str(uuid4())
    alarm_id = str(uuid4())

    with engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE organizations (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    plan TEXT NOT NULL,
                    monthly_replay_limit INT NOT NULL DEFAULT 0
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
                    is_golden BOOLEAN NOT NULL DEFAULT 0
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE replay_jobs (
                    id TEXT PRIMARY KEY,
                    agent_id TEXT NOT NULL,
                    mode TEXT NOT NULL,
                    candidate_config TEXT NOT NULL,
                    repeat_n INT NOT NULL DEFAULT 1,
                    pass_k_rate REAL,
                    avg_fidelity_score REAL,
                    cost_delta_usd REAL,
                    latency_delta_ms INT,
                    results TEXT,
                    status TEXT NOT NULL DEFAULT 'queued',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE usage_ledger (
                    id TEXT PRIMARY KEY,
                    org_id TEXT NOT NULL,
                    agent_id TEXT,
                    usage_type TEXT NOT NULL,
                    amount REAL NOT NULL,
                    recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
            text(
                "INSERT INTO organizations (id, name, plan, monthly_replay_limit) VALUES (:id, 'Test Org', :plan, :lim)"
            ),
            {"id": org_id, "plan": plan, "lim": monthly_replay_limit},
        )
        conn.execute(
            text(
                """
                INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider, max_daily_canary_spend_usd)
                VALUES (:id, :org_id, 'code-fixer-v2', 'h3', 'anthropic', :cap)
                """
            ),
            {"id": agent_id, "org_id": org_id, "cap": max_daily_canary_spend_usd},
        )
        conn.execute(
            text("INSERT INTO sessions (id, agent_id, is_golden) VALUES (:id, :agent_id, 1)"),
            {"id": str(uuid4()), "agent_id": agent_id},
        )
        conn.execute(
            text(
                """
                INSERT INTO drift_alarms (id, agent_id, severity, confidence_pct, p_value, e_value, radar_diff, bisect_attribution, evidence_pack)
                VALUES (:id, :agent_id, 'critical', 99.2, 0.004, 48.5, :diff, :bisect, :pack)
                """
            ),
            {
                "id": alarm_id,
                "agent_id": agent_id,
                "diff": json.dumps({"summary": "File reads dropped 6.6 -> 2.0"}),
                "bisect": json.dumps({"primary_cause": "effort"}),
                "pack": json.dumps({"sample_size": 10}),
            },
        )

    return engine, agent_id, alarm_id


@pytest.mark.asyncio
async def test_free_blocked_from_replays_and_pro_blocked_from_attack_splice(tmp_path) -> None:
    free_engine, free_agent, _ = _setup_replay_db(tmp_path, plan="free", monthly_replay_limit=0)
    free_app = create_app(config=ApiConfig(), engine=free_engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=free_app), base_url="http://api.local"
    ) as client:
        r_free = await client.post(
            f"/v1/agents/{free_agent}/replays",
            json={"mode": "free_run", "repeat_n": 3},
        )
        assert r_free.status_code == 402

    pro_engine, pro_agent, _ = _setup_replay_db(tmp_path, plan="pro", monthly_replay_limit=500)
    pro_app = create_app(config=ApiConfig(), engine=pro_engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=pro_app), base_url="http://api.local"
    ) as client:
        r_attack = await client.post(
            f"/v1/agents/{pro_agent}/replays",
            json={"mode": "attack_splice", "repeat_n": 1},
        )
        assert r_attack.status_code == 403


@pytest.mark.asyncio
async def test_enterprise_replay_bisect_and_signed_evidence_pack(tmp_path) -> None:
    engine, agent_id, alarm_id = _setup_replay_db(
        tmp_path, plan="enterprise", monthly_replay_limit=100000
    )
    app = create_app(config=ApiConfig(vault_master_key="evidence-signing-secret"), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # 1. Attack splice allowed on Enterprise
        created = await client.post(
            f"/v1/agents/{agent_id}/replays",
            json={
                "mode": "attack_splice",
                "candidate_config": {"model_id": "claude-sonnet-4-6", "reasoning_effort": "medium"},
                "repeat_n": 3,
            },
        )
        assert created.status_code == 201
        job = created.json()
        assert job["pass_k_rate"] is not None
        assert job["first_divergence_step"] == 3
        assert len(job["trajectory_diff"]) == 2

        fetched = await client.get(f"/v1/replays/{job['id']}")
        assert fetched.status_code == 200
        assert fetched.json()["id"] == job["id"]

        # 2. Stack Bisect
        bisect = await client.post(
            f"/v1/agents/{agent_id}/bisect",
            json={
                "alarm_id": alarm_id,
                "baseline_snapshot": {"reasoning_effort": "high", "model_id": "claude-sonnet-4-6"},
                "candidate_snapshot": {"reasoning_effort": "medium", "model_id": "claude-sonnet-4-6"},
            },
        )
        assert bisect.status_code == 201
        assert bisect.json()["primary_cause"] == "effort"

        # 3. Signed Evidence Pack download
        ev = await client.get(f"/v1/alarms/{alarm_id}/evidence-pack")
        assert ev.status_code == 200
        assert "attachment; filename=" in ev.headers.get("content-disposition", "")
        assert ev.headers.get("x-meridian-evidence-signature", "").startswith("sha256=")
        assert ev.json()["hmac_sha256"]
