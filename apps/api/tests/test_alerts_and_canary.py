"""Tests for MRD-A06: Alerting Pipeline (Slack Block Kit, PagerDuty v2, HMAC Webhooks) & Canary Trigger."""

from __future__ import annotations

import hashlib
import hmac
import json
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_alerts_db(tmp_path, plan: str = "pro") -> tuple[Engine, str, str, str]:
    db_file = tmp_path / "alerts_test.db"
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
                    plan TEXT NOT NULL DEFAULT 'free',
                    retention_days INT NOT NULL DEFAULT 7,
                    max_agents INT NOT NULL DEFAULT 1,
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
                    circuit_breaker_enabled BOOLEAN NOT NULL DEFAULT 0,
                    circuit_breaker_state TEXT NOT NULL DEFAULT 'CLOSED',
                    fallback_route TEXT,
                    canary_rollout_pct INT NOT NULL DEFAULT 0,
                    max_daily_canary_spend_usd REAL NOT NULL DEFAULT 0.10,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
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
            text("INSERT INTO organizations (id, name, plan) VALUES (:id, 'Test Org', :plan)"),
            {"id": org_id, "plan": plan},
        )
        conn.execute(
            text(
                "INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider) VALUES (:id, :org_id, 'code-fixer-v2', 'h1', 'anthropic')"
            ),
            {"id": agent_id, "org_id": org_id},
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
                "diff": json.dumps(
                    {"summary": "Files read before editing dropped 6.6 -> 2.0; thinking length down 70%"}
                ),
                "bisect": json.dumps(
                    {"primary_cause": "provider_reasoning_effort", "detail": "high -> medium"}
                ),
                "pack": json.dumps({"hmac": "sha256:abc123"}),
            },
        )

    return engine, org_id, agent_id, alarm_id


@pytest.mark.asyncio
async def test_free_tier_blocked_from_automated_alerting_and_canary(tmp_path) -> None:
    engine, _, agent_id, _ = _setup_alerts_db(tmp_path, plan="free")
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        r1 = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "slack", "target_url": "https://hooks.slack.com/services/T00/B00/XXX"},
        )
        assert r1.status_code == 402

        r2 = await client.post(
            f"/v1/agents/{agent_id}/canary/run",
            json={"estimated_cost_usd": 0.05},
        )
        assert r2.status_code == 402


@pytest.mark.asyncio
async def test_dispatch_slack_pagerduty_and_hmac_webhook_with_mock_transport(tmp_path) -> None:
    engine, _, agent_id, alarm_id = _setup_alerts_db(tmp_path, plan="pro")
    captured_requests: list[tuple[str, dict[str, str], bytes]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        captured_requests.append(
            (str(request.url), dict(request.headers), request.content)
        )
        return httpx.Response(200, json={"ok": True})

    app = create_app(config=ApiConfig(), engine=engine)
    app.state.alert_transport = httpx.MockTransport(handler)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # Configure Slack, PagerDuty v2, and HMAC-signed Webhook
        s_res = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "slack", "target_url": "https://hooks.slack.com/services/T1/B1/X1"},
        )
        assert s_res.status_code == 201

        pd_res = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={
                "channel_type": "pagerduty",
                "target_url": "https://events.pagerduty.com/v2/enqueue",
                "routing_key": "pd-routing-key-123",
            },
        )
        assert pd_res.status_code == 201

        wh_secret = "whsec_test_secret_999"
        wh_res = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={
                "channel_type": "webhook",
                "target_url": "https://example.com/meridian-webhook",
                "signing_secret": wh_secret,
            },
        )
        assert wh_res.status_code == 201
        assert wh_res.json()["has_signing_secret"] is True

        # Dispatch alarm
        d_res = await client.post(f"/v1/agents/{agent_id}/alarms/{alarm_id}/dispatch")
        assert d_res.status_code == 200
        d_json = d_res.json()
        assert d_json["dispatched_count"] == 3
        assert all(item["delivered"] is True for item in d_json["deliveries"])

    assert len(captured_requests) == 3

    # Verify Slack Block Kit payload
    slack_req = next(r for r in captured_requests if "slack.com" in r[0])
    slack_body = json.loads(slack_req[2])
    assert "blocks" in slack_body
    assert "99.2%" in slack_req[2].decode("utf-8")
    assert "Files read before editing dropped 6.6 -> 2.0" in slack_req[2].decode("utf-8")

    # Verify PagerDuty Events v2 payload
    pd_req = next(r for r in captured_requests if "pagerduty.com" in r[0])
    pd_body = json.loads(pd_req[2])
    assert pd_body["routing_key"] == "pd-routing-key-123"
    assert pd_body["event_action"] == "trigger"
    assert pd_body["payload"]["severity"] == "critical"

    # Verify HMAC-SHA256 Webhook signature
    wh_req = next(r for r in captured_requests if "example.com" in r[0])
    sig_header = wh_req[1].get("x-meridian-signature")
    expected_sig = "sha256=" + hmac.new(wh_secret.encode("utf-8"), wh_req[2], hashlib.sha256).hexdigest()
    assert sig_header == expected_sig


@pytest.mark.asyncio
async def test_canary_run_enforces_daily_spend_cap(tmp_path) -> None:
    engine, _, agent_id, _ = _setup_alerts_db(tmp_path, plan="pro")
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # Cap is 0.10 USD
        r1 = await client.post(
            f"/v1/agents/{agent_id}/canary/run",
            json={"estimated_cost_usd": 0.06},
        )
        assert r1.status_code == 202
        assert r1.json()["remaining_daily_budget_usd"] == 0.04

        r2 = await client.post(
            f"/v1/agents/{agent_id}/canary/run",
            json={"estimated_cost_usd": 0.06},
        )
        assert r2.status_code == 429


@pytest.mark.asyncio
async def test_ssrf_url_blocked_and_dispatch_isolates_failures(tmp_path) -> None:
    engine, _, agent_id, alarm_id = _setup_alerts_db(tmp_path, plan="pro")

    def flaky_handler(request: httpx.Request) -> httpx.Response:
        if "broken.example.com" in str(request.url):
            raise httpx.ConnectError("connection refused", request=request)
        return httpx.Response(200, json={"ok": True})

    app = create_app(config=ApiConfig(), engine=engine)
    app.state.alert_transport = httpx.MockTransport(flaky_handler)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        for bad_url in [
            "http://169.254.169.254/latest/meta-data",
            "http://127.0.0.1:8080/hook",
            "http://localhost:5432/hook",
            "ftp://example.com/hook",
        ]:
            bad_res = await client.post(
                f"/v1/agents/{agent_id}/alerts/channels",
                json={"channel_type": "webhook", "target_url": bad_url},
            )
            assert bad_res.status_code == 422

        # Register 1 failing and 1 healthy channel
        await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "webhook", "target_url": "https://broken.example.com/hook"},
        )
        await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "slack", "target_url": "https://hooks.slack.com/services/T1/B1/X1"},
        )

        res = await client.post(f"/v1/agents/{agent_id}/alarms/{alarm_id}/dispatch")
        assert res.status_code == 200
        deliveries = res.json()["deliveries"]
        assert len(deliveries) == 2
        assert any(d["delivered"] is False and "error" in d for d in deliveries)
        assert any(d["delivered"] is True and d["channel_type"] == "slack" for d in deliveries)
