"""Tests for MRD-A10: Stripe Billing ($0/$99/Custom), Entitlements, RBAC/SSO & Audit Logs."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from uuid import uuid4

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig


def _setup_billing_db(tmp_path) -> tuple[Engine, str]:
    db_file = tmp_path / "billing_test.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = str(uuid4())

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
                    monthly_replay_limit INT NOT NULL DEFAULT 0,
                    stripe_customer_id TEXT UNIQUE,
                    stripe_subscription_id TEXT,
                    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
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
            text("INSERT INTO organizations (id, name) VALUES (:id, 'Acme AI')"),
            {"id": org_id},
        )
    return engine, org_id


def _sign_stripe_event(raw_body: bytes, secret: str) -> str:
    ts = str(int(time.time()))
    signed_payload = f"{ts}.".encode("utf-8") + raw_body
    sig = hmac.new(secret.encode("utf-8"), signed_payload, hashlib.sha256).hexdigest()
    return f"t={ts},v1={sig}"


@pytest.mark.asyncio
async def test_signed_stripe_webhook_updates_org_limits_and_writes_audit_log(tmp_path) -> None:
    engine, org_id = _setup_billing_db(tmp_path)
    secret = "whsec_test_stripe_123"
    app = create_app(config=ApiConfig(stripe_webhook_secret=secret), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # 1. Invalid signature rejected with 400
        bad_res = await client.post(
            "/v1/billing/webhook",
            content=b'{"type":"checkout.session.completed"}',
            headers={"Stripe-Signature": "t=123,v1=bad"},
        )
        assert bad_res.status_code == 400

        # 2. Signed checkout.session.completed upgrades Free -> Pro ($99/mo)
        pro_event = {
            "type": "checkout.session.completed",
            "data": {
                "object": {
                    "metadata": {"org_id": org_id, "plan": "pro"},
                    "customer": "cus_123",
                    "subscription": "sub_123",
                }
            },
        }
        pro_bytes = json.dumps(pro_event).encode("utf-8")
        ok_res = await client.post(
            "/v1/billing/webhook",
            content=pro_bytes,
            headers={"Stripe-Signature": _sign_stripe_event(pro_bytes, secret)},
        )
        assert ok_res.status_code == 200
        assert ok_res.json()["plan"] == "pro"

        ent = await client.get(f"/v1/orgs/{org_id}/entitlements")
        assert ent.status_code == 200
        assert ent.json()["max_agents"] == 5
        assert ent.json()["retention_days"] == 30
        assert ent.json()["monthly_replay_limit"] == 500

        # 3. invoice.payment_failed downgrades back to Free. Invoice objects carry no
        # checkout metadata; the org is found through the saved Stripe customer id.
        fail_event = {
            "type": "invoice.payment_failed",
            "data": {"object": {"customer": "cus_123"}},
        }
        fail_bytes = json.dumps(fail_event).encode("utf-8")
        fail_res = await client.post(
            "/v1/billing/webhook",
            content=fail_bytes,
            headers={"Stripe-Signature": _sign_stripe_event(fail_bytes, secret)},
        )
        assert fail_res.status_code == 200
        assert fail_res.json()["plan"] == "free"

        # 4. EU AI Act audit_logs recorded both events
        logs = await client.get(f"/v1/orgs/{org_id}/audit-logs")
        assert logs.status_code == 200
        actions = [entry["action"] for entry in logs.json()]
        assert "billing.checkout.session.completed" in actions
        assert "billing.invoice.payment_failed" in actions


@pytest.mark.asyncio
async def test_rbac_blocks_viewer_and_sso_metadata_works(tmp_path) -> None:
    engine, org_id = _setup_billing_db(tmp_path)
    app = create_app(config=ApiConfig(), engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # Viewer cannot trigger billing checkout
        r_viewer = await client.post(
            "/v1/billing/checkout",
            json={"org_id": org_id, "plan": "pro"},
            headers={"X-Meridian-Role": "Viewer", "X-Meridian-Actor": "alice@acme.ai"},
        )
        assert r_viewer.status_code == 403

        # Security Admin can trigger checkout
        r_admin = await client.post(
            "/v1/billing/checkout",
            json={"org_id": org_id, "plan": "pro"},
            headers={"X-Meridian-Role": "Security Admin", "X-Meridian-Actor": "sec@acme.ai"},
        )
        assert r_admin.status_code == 200
        assert "checkout_url" in r_admin.json()

        # SSO metadata & callback
        meta = await client.get("/v1/auth/sso/metadata")
        assert meta.status_code == 200
        assert "saml_entity_id" in meta.json()

        cb = await client.post(
            "/v1/auth/sso/callback",
            json={
                "provider": "oidc",
                "assertion_or_code": "oidc_auth_code_987654",
                "email": "admin@acme.ai",
                "org_id": org_id,
                "role": "Security Admin",
            },
        )
        assert cb.status_code == 200
        assert cb.json()["status"] == "authenticated"


@pytest.mark.asyncio
async def test_production_mode_refuses_dev_fallback_secrets(tmp_path, monkeypatch) -> None:
    engine, _ = _setup_billing_db(tmp_path)

    # Production refuses to start with missing or publicly known secrets.
    for bad in (
        {"vault_master_key": None, "evidence_signing_key": None},
        {
            "vault_master_key": "dev-only-32-byte-base64-key-change-me",
            "evidence_signing_key": "dev-evidence-signing-key-change-me",
        },
    ):
        with pytest.raises(RuntimeError, match="MERIDIAN_VAULT_MASTER_KEY"):
            create_app(config=ApiConfig(environment="production", **bad), engine=engine)

    create_app(
        config=ApiConfig(
            environment="production",
            vault_master_key="x" * 44,
            evidence_signing_key="real-evidence-signing-key",
        ),
        engine=engine,
    )

    # Without a webhook secret, webhooks are refused in every environment (a signature
    # made with a public default proves nothing).
    dev_app = create_app(config=ApiConfig(stripe_webhook_secret=None), engine=engine)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=dev_app), base_url="http://api.local"
    ) as client:
        res = await client.post(
            "/v1/billing/webhook",
            content=b'{"type":"checkout.session.completed"}',
            headers={"Stripe-Signature": "t=123,v1=abc"},
        )
        assert res.status_code == 503

    monkeypatch.setenv("MERIDIAN_ENV", "production")
    monkeypatch.delenv("MERIDIAN_VAULT_MASTER_KEY", raising=False)
    from meridian_api.vault import encrypt_provider_key

    with pytest.raises(RuntimeError, match="MERIDIAN_VAULT_MASTER_KEY"):
        encrypt_provider_key("sk-prod-key-1234", master_secret=None)
