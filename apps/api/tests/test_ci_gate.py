"""Tests for MRD-A11: Statistical CI Gate API, Circuit Breaker, and GitHub Action."""

from __future__ import annotations

import importlib.util
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
import yaml
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_gate_db(tmp_path, plan: str = "pro") -> tuple[Engine, str]:
    db_file = tmp_path / f"gate_{plan}.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = str(uuid4())
    agent_id = str(uuid4())

    with engine.begin() as conn:
        conn.execute(
            text("CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT NOT NULL, plan TEXT NOT NULL)")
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
                    canary_rollout_pct INT NOT NULL DEFAULT 0
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE audit_logs (
                    id TEXT PRIMARY KEY,
                    org_id TEXT NOT NULL,
                    actor_id TEXT NOT NULL,
                    action TEXT NOT NULL,
                    target_id TEXT,
                    metadata TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text("INSERT INTO organizations (id, name, plan) VALUES (:id, 'Gate Org', :plan)"),
            {"id": org_id, "plan": plan},
        )
        conn.execute(
            text(
                "INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider) VALUES (:id, :org_id, 'code-fixer-v2', 'h4', 'anthropic')"
            ),
            {"id": agent_id, "org_id": org_id},
        )
    return engine, agent_id


@pytest.mark.asyncio
async def test_ci_gate_pass_vs_regression_422_and_free_402(tmp_path) -> None:
    free_engine, free_agent = _setup_gate_db(tmp_path, plan="free")
    free_app = create_app(config=ApiConfig(), engine=free_engine)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=free_app), base_url="http://api.local"
    ) as client:
        r_free = await client.post(
            "/v1/ci/gate",
            json={"agent_id": free_agent, "pr_sha": "abc12345"},
        )
        assert r_free.status_code == 402

    pro_engine, pro_agent = _setup_gate_db(tmp_path, plan="pro")
    pro_app = create_app(config=ApiConfig(), engine=pro_engine)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=pro_app), base_url="http://api.local"
    ) as client:
        r_pass = await client.post(
            "/v1/ci/gate",
            json={
                "agent_id": pro_agent,
                "pr_sha": "1111aaaa",
                "candidate_config": {"reasoning_effort": "high"},
            },
        )
        assert r_pass.status_code == 200
        assert r_pass.json()["status"] == "PASS"
        assert "8-Axis Radar Diff" in r_pass.json()["markdown_summary"]

        r_fail = await client.post(
            "/v1/ci/gate",
            json={
                "agent_id": pro_agent,
                "pr_sha": "2222bbbb",
                "candidate_config": {"reasoning_effort": "medium"},
            },
        )
        assert r_fail.status_code == 422
        assert r_fail.json()["status"] == "REGRESSION_DETECTED"
        assert r_fail.json()["p_value"] < 0.05

        # Circuit breaker RBAC: Viewer blocked, Engineer allowed
        r_cb_viewer = await client.post(
            f"/v1/agents/{pro_agent}/circuit-breaker",
            json={"circuit_breaker_enabled": True, "circuit_breaker_state": "OPEN"},
            headers={"X-Meridian-Role": "Viewer"},
        )
        assert r_cb_viewer.status_code == 403

        r_cb_eng = await client.post(
            f"/v1/agents/{pro_agent}/circuit-breaker",
            json={
                "circuit_breaker_enabled": True,
                "circuit_breaker_state": "OPEN",
                "fallback_route": "openai/gpt-5.2",
                "canary_rollout_pct": 5,
            },
            headers={"X-Meridian-Role": "Engineer"},
        )
        assert r_cb_eng.status_code == 200
        # The database and proxy only know CLOSED/TRIPPED; "OPEN" is stored as TRIPPED.
        assert r_cb_eng.json()["circuit_breaker_state"] == "TRIPPED"
        assert r_cb_eng.json()["fallback_route"] == "openai/gpt-5.2"
        # Agent is on anthropic: the proxy will not apply an openai fallback, and says so.
        assert "differs from the agent's provider" in r_cb_eng.json()["fallback_warning"]

        bad_route = await client.post(
            f"/v1/agents/{pro_agent}/circuit-breaker",
            json={"fallback_route": "not-a-route"},
        )
        assert bad_route.status_code == 422

        # Migration Certificate: nothing issued yet -> 404 (never a fabricated GO)
        cert_get = await client.get(f"/v1/agents/{pro_agent}/migration-certificate")
        assert cert_get.status_code == 404

        cert_post = await client.post(
            f"/v1/agents/{pro_agent}/migration-certificate",
            json={"source_model": "gpt-4o", "target_model": "gpt-5.2", "pass_k_rate": 0.96, "hijack_delta": 0.0},
            headers={"X-Meridian-Role": "Security Admin", "X-Meridian-Actor": "sec@acme.ai"},
        )
        assert cert_post.status_code == 200
        assert cert_post.json()["verdict"] == "GO"

        cert_latest = await client.get(f"/v1/agents/{pro_agent}/migration-certificate")
        assert cert_latest.status_code == 200
        assert cert_latest.json()["approved_by"] == "sec@acme.ai"


def test_github_action_yaml_schema_and_gate_exit_codes(monkeypatch, tmp_path) -> None:
    repo_root = Path(__file__).resolve().parents[3]
    action_yml = repo_root / ".github" / "actions" / "meridian-gate" / "action.yml"
    assert action_yml.exists()
    parsed = yaml.safe_load(action_yml.read_text(encoding="utf-8"))
    assert parsed["name"] == "Meridian Statistical CI Gate"
    assert set(["meridian-api-key", "agent-id", "config-path", "meridian-url"]).issubset(
        parsed["inputs"].keys()
    )
    assert parsed["runs"]["using"] == "composite"

    gate_py = repo_root / ".github" / "actions" / "meridian-gate" / "gate.py"
    spec = importlib.util.spec_from_file_location("meridian_gate_script", gate_py)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    out_file = tmp_path / "github_output.txt"
    monkeypatch.setenv("GITHUB_OUTPUT", str(out_file))
    monkeypatch.setenv("MERIDIAN_AGENT_ID", "agent-123")
    monkeypatch.setenv("MERIDIAN_API_KEY", "mrd_live_test")

    monkeypatch.setattr(
        mod,
        "call_ci_gate",
        lambda **_: (422, {"status": "REGRESSION_DETECTED", "markdown_summary": "### Regression"}),
    )
    assert mod.main() == 1
    assert "verdict=REGRESSION_DETECTED" in out_file.read_text(encoding="utf-8")

    monkeypatch.setattr(
        mod,
        "call_ci_gate",
        lambda **_: (200, {"status": "PASS", "markdown_summary": "### Pass"}),
    )
    assert mod.main() == 0
