"""API behaviour against a real PostgreSQL 16 database.

The rest of the API suite runs on SQLite, which accepts things Postgres rejects
(non-UUID ids, plain strings in JSONB columns, values outside CHECK constraints).
These tests run the Alembic migrations and exercise those paths for real.

Skipped unless MERIDIAN_TEST_DATABASE_URL points at an empty, disposable database:

    MERIDIAN_TEST_DATABASE_URL=postgresql+psycopg://meridian:meridian@localhost:5432/meridian_test
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text

from meridian_api.app import create_app
from meridian_api.config import ApiConfig

DB_URL = os.environ.get("MERIDIAN_TEST_DATABASE_URL")
REPO_ROOT = Path(__file__).resolve().parents[3]
WEBHOOK_SECRET = "whsec_integration_test_secret"

pytestmark = pytest.mark.skipif(not DB_URL, reason="MERIDIAN_TEST_DATABASE_URL not set")


@pytest.fixture(scope="module")
def engine():
    eng = create_engine(DB_URL)
    with eng.begin() as conn:
        conn.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    subprocess.run(
        [sys.executable, "-m", "alembic", "-c", "infra/db/alembic.ini", "upgrade", "head"],
        cwd=REPO_ROOT,
        env={**os.environ, "DATABASE_URL": DB_URL},
        check=True,
    )
    yield eng
    eng.dispose()


@pytest.fixture
def org_and_agent(engine):
    org_id, agent_id = str(uuid4()), str(uuid4())
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO organizations (id, name, plan, retention_days, max_agents, monthly_replay_limit) "
                "VALUES (CAST(:o AS uuid), 'Acme', 'pro', 30, 5, 500)"
            ),
            {"o": org_id},
        )
        conn.execute(
            text(
                "INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider) "
                "VALUES (CAST(:a AS uuid), CAST(:o AS uuid), 'bot', :h, 'openai')"
            ),
            {"a": agent_id, "o": org_id, "h": uuid4().hex},
        )
    return org_id, agent_id


@pytest.fixture
def client(engine):
    app = create_app(
        config=ApiConfig(database_url=DB_URL, stripe_webhook_secret=WEBHOOK_SECRET),
        engine=engine,
    )
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://api.local")


@pytest.mark.asyncio
async def test_malformed_ids_return_422_not_500(client) -> None:
    async with client:
        for path in ("/v1/agents/not-a-uuid", "/v1/sessions/not-a-uuid", "/v1/agents/x/alarms"):
            res = await client.get(path)
            assert res.status_code == 422, (path, res.status_code, res.text)
        res = await client.post("/v1/agents", json={"org_id": "bad", "name": "x"})
        assert res.status_code == 422


@pytest.mark.asyncio
async def test_circuit_breaker_round_trip_matches_proxy_contract(client, engine, org_and_agent) -> None:
    _, agent_id = org_and_agent
    async with client:
        res = await client.post(
            f"/v1/agents/{agent_id}/circuit-breaker",
            json={
                "circuit_breaker_enabled": True,
                "circuit_breaker_state": "OPEN",
                "fallback_route": "openai/gpt-5.2",
                "canary_rollout_pct": 10,
            },
        )
        agent = (await client.get(f"/v1/agents/{agent_id}")).json()
    assert res.status_code == 200, res.text
    assert res.json()["circuit_breaker_state"] == "TRIPPED"
    assert res.json()["fallback_route"] == "openai/gpt-5.2"
    assert res.json()["fallback_warning"] is None  # same provider as the agent
    with engine.connect() as conn:
        stored = conn.execute(
            text("SELECT fallback_route FROM agents WHERE id = CAST(:a AS uuid)"), {"a": agent_id}
        ).scalar()
    # Stored as the JSONB object the proxy's policy lookup reads.
    assert stored == {"provider": "openai", "model": "gpt-5.2"}
    # The dashboard reads the route back from the agent itself.
    assert agent["fallback_route"] == "openai/gpt-5.2"
    assert agent["created_at"]


@pytest.mark.asyncio
async def test_session_list_recent_window_on_postgres(client, engine, org_and_agent) -> None:
    _, agent_id = org_and_agent
    cassette = {"steps": [{"step_index": 0, "role": "user", "content": "Classify claim CLM-1"}]}
    with engine.begin() as conn:
        for hours_ago in (2, 30):
            conn.execute(
                text(
                    "INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, expires_at, created_at) "
                    "VALUES (CAST(:id AS uuid), CAST(:a AS uuid), :ext, CAST('{}' AS jsonb), CAST(:c AS jsonb), "
                    "now() + interval '30 days', now() - make_interval(hours => :h))"
                ),
                {"id": str(uuid4()), "a": agent_id, "ext": f"s{hours_ago}", "c": json.dumps(cassette), "h": hours_ago},
            )
    async with client:
        recent = await client.get(f"/v1/agents/{agent_id}/sessions?since_hours=24")
        everything = await client.get(f"/v1/agents/{agent_id}/sessions")
    assert recent.status_code == 200, recent.text
    assert [i["external_session_id"] for i in recent.json()["items"]] == ["s2"]
    assert everything.json()["total"] == 2
    assert everything.json()["items"][0]["title"] == "Classify claim CLM-1"


@pytest.mark.asyncio
async def test_alert_channels_table_comes_from_migration(client, org_and_agent) -> None:
    _, agent_id = org_and_agent
    async with client:
        created = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "webhook", "target_url": "https://hooks.example.com/meridian"},
        )
        listed = await client.get(f"/v1/agents/{agent_id}/alerts/channels")
        internal = await client.post(
            f"/v1/agents/{agent_id}/alerts/channels",
            json={"channel_type": "webhook", "target_url": "http://postgres:5432/"},
        )
    assert created.status_code in (200, 201), created.text
    assert listed.status_code == 200 and len(listed.json()) == 1
    assert internal.status_code == 422


@pytest.mark.asyncio
async def test_openai_shaped_trace_import(client, org_and_agent) -> None:
    _, agent_id = org_and_agent
    trace = {
        "id": "trace_1",
        "metadata": {"model": "gpt-4o"},
        "messages": [
            {"role": "user", "content": [{"type": "text", "text": "fix the bug, mail bob@corp.com"}]},
            {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {"id": "c1", "type": "function", "function": {"name": "read_file", "arguments": "{\"path\": \"a.py\"}"}}
                ],
            },
        ],
    }
    async with client:
        ok = await client.post("/v1/imports/braintrust", json={"agent_id": agent_id, "payload": trace})
        bad = await client.post(
            "/v1/imports/braintrust", json={"agent_id": agent_id, "payload": {"messages": "nope"}}
        )
        empty = await client.post(
            "/v1/imports/braintrust", json={"agent_id": agent_id, "payload": {"messages": [1, 2]}}
        )
        session = await client.get(f"/v1/sessions/{ok.json()['session_uuid']}")
    assert ok.status_code == 201, ok.text
    assert ok.json()["step_count"] == 2
    assert bad.status_code == 422
    assert empty.status_code == 422
    stored = json.dumps(session.json())
    assert "bob@corp.com" not in stored and "read_file" in stored


def _signed(body: dict) -> tuple[bytes, str]:
    raw = json.dumps(body).encode()
    ts = str(int(time.time()))
    sig = hmac.new(WEBHOOK_SECRET.encode(), f"{ts}.".encode() + raw, hashlib.sha256).hexdigest()
    return raw, f"t={ts},v1={sig}"


@pytest.mark.asyncio
async def test_stripe_lifecycle_and_checkout_guards(client, engine, org_and_agent) -> None:
    org_id, _ = org_and_agent
    async with client:
        enterprise = await client.post("/v1/billing/checkout", json={"org_id": org_id, "plan": "enterprise"})
        redirect = await client.post(
            "/v1/billing/checkout", json={"org_id": org_id, "success_url": "https://evil.example/x"}
        )
        missing = await client.post("/v1/billing/checkout", json={"org_id": str(uuid4())})

        raw, sig = _signed(
            {
                "type": "checkout.session.completed",
                "data": {"object": {"metadata": {"org_id": org_id, "plan": "enterprise"}, "customer": "cus_9", "subscription": "sub_9"}},
            }
        )
        upgraded = await client.post("/v1/billing/webhook", content=raw, headers={"Stripe-Signature": sig})

        raw, sig = _signed({"type": "customer.subscription.deleted", "data": {"object": {"customer": "cus_9"}}})
        cancelled = await client.post("/v1/billing/webhook", content=raw, headers={"Stripe-Signature": sig})

        raw, sig = _signed(
            {"type": "checkout.session.completed", "data": {"object": {"metadata": {"org_id": "garbage"}}}}
        )
        garbage = await client.post("/v1/billing/webhook", content=raw, headers={"Stripe-Signature": sig})

    assert enterprise.status_code == 422
    assert redirect.status_code == 422
    assert missing.status_code == 404
    # Metadata asking for enterprise still only grants what was sold: Pro.
    assert upgraded.status_code == 200 and upgraded.json()["plan"] == "pro"
    assert cancelled.status_code == 200 and cancelled.json()["plan"] == "free"
    # Acknowledged (no Stripe retry storm), not a 500.
    assert garbage.status_code == 200 and garbage.json()["ignored"] is True
    with engine.connect() as conn:
        row = conn.execute(
            text("SELECT plan, stripe_customer_id FROM organizations WHERE id = CAST(:o AS uuid)"),
            {"o": org_id},
        ).one()
    assert tuple(row) == ("free", "cus_9")


@pytest.mark.asyncio
async def test_stripe_events_never_change_an_enterprise_plan(client, engine, org_and_agent) -> None:
    org_id, _ = org_and_agent
    with engine.begin() as conn:
        conn.execute(
            text("UPDATE organizations SET plan = 'enterprise', stripe_customer_id = 'cus_ent' WHERE id = CAST(:o AS uuid)"),
            {"o": org_id},
        )
    async with client:
        raw, sig = _signed({"type": "customer.subscription.deleted", "data": {"object": {"customer": "cus_ent"}}})
        res = await client.post("/v1/billing/webhook", content=raw, headers={"Stripe-Signature": sig})
    assert res.status_code == 200 and res.json()["updated"] is False
    with engine.connect() as conn:
        plan = conn.execute(text("SELECT plan FROM organizations WHERE id = CAST(:o AS uuid)"), {"o": org_id}).scalar()
    assert plan == "enterprise"
