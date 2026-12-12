"""Tests for MRD-A03: Agent Registration, Ingestion Tokens, AES-256-GCM BYOK Vault, and Trace Imports."""

import json

import httpx
import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from meridian_api.app import create_app
from meridian_api.config import ApiConfig
from meridian_api.vault import decrypt_provider_key, encrypt_provider_key, hash_ingestion_token


def _setup_test_db(tmp_path) -> tuple[Engine, str]:
    db_file = tmp_path / "api_test.db"
    engine = create_engine(f"sqlite+pysqlite:///{db_file}")
    org_id = "11111111-1111-1111-1111-111111111111"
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
                    max_daily_canary_spend_usd REAL NOT NULL DEFAULT 2.00,
                    created_at TEXT DEFAULT CURRENT_TIMESTAMP
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE encrypted_provider_keys (
                    id TEXT PRIMARY KEY,
                    org_id TEXT NOT NULL,
                    provider TEXT NOT NULL,
                    ciphertext BLOB NOT NULL,
                    key_nonce BLOB NOT NULL,
                    UNIQUE (org_id, provider)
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
                    expires_at TEXT NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                "INSERT INTO organizations (id, name, plan, retention_days, max_agents) VALUES (:id, 'Free Org', 'free', 7, 1)"
            ),
            {"id": org_id},
        )
    return engine, org_id


def test_aes_256_gcm_vault_roundtrip() -> None:
    secret = "super-master-secret-32bytes"
    ct, nonce = encrypt_provider_key("sk-ant-secret-key-1234", master_secret=secret)
    assert b"sk-ant-secret-key-1234" not in ct
    assert len(nonce) == 12
    assert decrypt_provider_key(ct, nonce, master_secret=secret) == "sk-ant-secret-key-1234"


@pytest.mark.asyncio
async def test_agent_registration_entitlement_gate_and_vault(tmp_path) -> None:
    engine, org_id = _setup_test_db(tmp_path)
    cfg = ApiConfig(vault_master_key="test-vault-master-key-001")
    app = create_app(config=cfg, engine=engine)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.local"
    ) as client:
        # 1. Create first agent (allowed on Free plan, max_agents=1)
        r1 = await client.post(
            "/v1/agents",
            json={"org_id": org_id, "name": "refund-bot", "default_provider": "anthropic"},
        )
        assert r1.status_code == 201
        data = r1.json()
        assert data["ingestion_token"].startswith("mrd_live_")
        assert data["proxy_base_url"].endswith(f"/a/{data['id']}/anthropic/v1")

        # Verify only SHA-256 hash stored in DB
        with engine.connect() as conn:
            stored_hash = conn.execute(
                text("SELECT ingestion_token_hash FROM agents WHERE id = :id"),
                {"id": data["id"]},
            ).scalar()
        assert stored_hash == hash_ingestion_token(data["ingestion_token"])

        # 2. Second agent blocked by Free plan entitlement (402)
        r2 = await client.post(
            "/v1/agents",
            json={"org_id": org_id, "name": "second-bot", "default_provider": "openai"},
        )
        assert r2.status_code == 402
        assert r2.json()["detail"]["error"] == "agent_limit_reached"

        # 3. Store encrypted BYOK provider key + daily spend cap
        k1 = await client.post(
            f"/v1/agents/{data['id']}/keys",
            json={
                "provider": "anthropic",
                "api_key": "sk-ant-api03-very-secret-key",
                "max_daily_canary_spend_usd": 5.5,
            },
        )
        assert k1.status_code == 200
        assert k1.json() == {"provider": "anthropic", "configured": True}

        # Verify plaintext never returned via GET /keys and ciphertext decrypts cleanly
        k_list = await client.get(f"/v1/agents/{data['id']}/keys")
        assert k_list.status_code == 200
        assert "sk-ant-api03" not in json.dumps(k_list.json())
        assert k_list.json() == [{"provider": "anthropic", "configured": True}]

        with engine.connect() as conn:
            row = conn.execute(
                text("SELECT ciphertext, key_nonce FROM encrypted_provider_keys WHERE org_id = :o"),
                {"o": org_id},
            ).fetchone()
        assert decrypt_provider_key(row[0], row[1], master_secret="test-vault-master-key-001") == "sk-ant-api03-very-secret-key"

        # 4. Import trace via POST /v1/imports/langfuse
        imp = await client.post(
            "/v1/imports/langfuse",
            json={
                "agent_id": data["id"],
                "payload": {"id": "lf_trace_99", "model": "claude-sonnet-4-6", "input": "hi", "output": "ok"},
            },
        )
        assert imp.status_code == 201
        assert imp.json()["external_session_id"] == "lf_trace_99"
        assert imp.json()["step_count"] == 2

        # 5. List agents without org_id (used by apps/web dashboard)
        ag_list = await client.get("/v1/agents")
        assert ag_list.status_code == 200
        assert len(ag_list.json()) == 1
        assert ag_list.json()[0]["name"] == "refund-bot"


@pytest.mark.asyncio
async def test_operational_error_returns_503_json() -> None:
    """Unreachable database returns structured 503 JSON instead of raw 500 text."""
    bad_engine = create_engine("sqlite+pysqlite:///Z:/nonexistent_dir_002/missing.db")
    app = create_app(
        config=ApiConfig(database_url="sqlite+pysqlite:///Z:/nonexistent_dir_002/missing.db"),
        engine=bad_engine,
    )
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/v1/agents")
        assert res.status_code == 503
        assert "Database unreachable" in res.json()["detail"]
