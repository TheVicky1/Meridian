"""Agent registration, ingestion token, and AES-256-GCM BYOK Vault endpoints."""

from __future__ import annotations

from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import text
from sqlalchemy.engine import Engine

from meridian_api.auth import require_roles
from meridian_api.vault import encrypt_provider_key, generate_ingestion_token

router = APIRouter(prefix="/v1/agents", tags=["agents"])


class CreateAgentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    org_id: str = Field(..., min_length=1)
    name: str = Field(..., min_length=1, max_length=120)
    default_provider: Literal["openai", "anthropic", "gemini", "bedrock", "vertex", "openrouter"] = "openai"
    proxy_base_host: str = "https://proxy.meridian.dev"


class CreateAgentResponse(BaseModel):
    id: str
    org_id: str
    name: str
    default_provider: str
    ingestion_token: str
    proxy_base_url: str


class AgentSummary(BaseModel):
    id: str
    org_id: str
    name: str
    default_provider: str
    circuit_breaker_enabled: bool
    circuit_breaker_state: str
    canary_rollout_pct: int
    max_daily_canary_spend_usd: float


class UpsertProviderKeyRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    provider: Literal["openai", "anthropic", "gemini", "bedrock", "vertex", "openrouter"]
    api_key: str = Field(..., min_length=8)
    max_daily_canary_spend_usd: float | None = Field(default=None, gt=0.0, le=1000.0)


class ProviderKeyStatus(BaseModel):
    provider: str
    configured: bool


def _is_pg(engine: Engine) -> bool:
    return engine.dialect.name == "postgresql"


@router.post("", response_model=CreateAgentResponse, status_code=status.HTTP_201_CREATED)
def create_agent(payload: CreateAgentRequest, request: Request) -> CreateAgentResponse:
    """Register a monitored AI agent, enforcing org.max_agents entitlement."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"

    with engine.begin() as conn:
        org_row = conn.execute(
            # FOR UPDATE serialises concurrent registrations so max_agents holds.
            text(
                f"SELECT id, plan, max_agents FROM organizations WHERE id = {org_expr}"
                + (" FOR UPDATE" if is_pg else "")
            ),
            {"org_id": payload.org_id},
        ).mappings().first()
        if not org_row:
            raise HTTPException(status_code=404, detail="Organization not found.")

        current_count = int(
            conn.execute(
                text(f"SELECT count(*) FROM agents WHERE org_id = {org_expr}"),
                {"org_id": payload.org_id},
            ).scalar()
            or 0
        )
        max_agents = int(org_row["max_agents"])
        if current_count >= max_agents:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail={
                    "error": "agent_limit_reached",
                    "plan": org_row["plan"],
                    "max_agents": max_agents,
                    "message": "Upgrade to Pro ($99/mo) or Enterprise to monitor more agents.",
                },
            )

        agent_id = str(uuid4())
        token, token_hash = generate_ingestion_token()
        conn.execute(
            text(
                f"""
                INSERT INTO agents (id, org_id, name, ingestion_token_hash, default_provider)
                VALUES ({id_expr}, {org_expr}, :name, :token_hash, :provider)
                """
            ),
            {
                "id": agent_id,
                "org_id": payload.org_id,
                "name": payload.name,
                "token_hash": token_hash,
                "provider": payload.default_provider,
            },
        )

    base_host = payload.proxy_base_host.rstrip("/")
    return CreateAgentResponse(
        id=agent_id,
        org_id=payload.org_id,
        name=payload.name,
        default_provider=payload.default_provider,
        ingestion_token=token,
        proxy_base_url=f"{base_host}/a/{agent_id}/{payload.default_provider}/v1",
    )


@router.get("", response_model=list[AgentSummary])
def list_agents(request: Request, org_id: str | None = None) -> list[AgentSummary]:
    """List monitored agents, optionally filtered by org_id."""
    engine: Engine = request.app.state.engine
    org_expr = "CAST(:org_id AS uuid)" if _is_pg(engine) else ":org_id"
    where_sql = f"WHERE org_id = {org_expr}" if org_id else ""
    params = {"org_id": org_id} if org_id else {}
    with engine.connect() as conn:
        rows = conn.execute(
            text(
                f"""
                SELECT id, org_id, name, default_provider, circuit_breaker_enabled,
                       circuit_breaker_state, canary_rollout_pct, max_daily_canary_spend_usd
                FROM agents
                {where_sql}
                ORDER BY created_at DESC
                """
            ),
            params,
        ).mappings().all()

    return [
        AgentSummary(
            id=str(r["id"]),
            org_id=str(r["org_id"]),
            name=str(r["name"]),
            default_provider=str(r["default_provider"]),
            circuit_breaker_enabled=bool(r["circuit_breaker_enabled"]),
            circuit_breaker_state=str(r["circuit_breaker_state"]),
            canary_rollout_pct=int(r["canary_rollout_pct"]),
            max_daily_canary_spend_usd=float(r["max_daily_canary_spend_usd"]),
        )
        for r in rows
    ]


@router.get("/{agent_id}", response_model=AgentSummary)
def get_agent(agent_id: str, request: Request) -> AgentSummary:
    """Fetch a single monitored agent's configuration."""
    engine: Engine = request.app.state.engine
    ag_expr = "CAST(:agent_id AS uuid)" if _is_pg(engine) else ":agent_id"
    with engine.connect() as conn:
        r = conn.execute(
            text(
                f"""
                SELECT id, org_id, name, default_provider, circuit_breaker_enabled,
                       circuit_breaker_state, canary_rollout_pct, max_daily_canary_spend_usd
                FROM agents
                WHERE id = {ag_expr}
                """
            ),
            {"agent_id": agent_id},
        ).mappings().first()

    if not r:
        raise HTTPException(status_code=404, detail="Agent not found.")

    return AgentSummary(
        id=str(r["id"]),
        org_id=str(r["org_id"]),
        name=str(r["name"]),
        default_provider=str(r["default_provider"]),
        circuit_breaker_enabled=bool(r["circuit_breaker_enabled"]),
        circuit_breaker_state=str(r["circuit_breaker_state"]),
        canary_rollout_pct=int(r["canary_rollout_pct"]),
        max_daily_canary_spend_usd=float(r["max_daily_canary_spend_usd"]),
    )


@router.post("/{agent_id}/keys", response_model=ProviderKeyStatus)
def upsert_provider_key(
    agent_id: str,
    payload: UpsertProviderKeyRequest,
    request: Request,
) -> ProviderKeyStatus:
    """Encrypt and store a BYOK provider key in encrypted_provider_keys (AES-256-GCM)."""
    require_roles(request, ("Engineer", "Security Admin"))
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    master_key = getattr(request.app.state.config, "vault_master_key", None)
    ciphertext, nonce = encrypt_provider_key(payload.api_key, master_secret=master_key)

    with engine.begin() as conn:
        agent_row = conn.execute(
            text(f"SELECT id, org_id FROM agents WHERE id = {ag_expr}"),
            {"agent_id": agent_id},
        ).mappings().first()
        if not agent_row:
            raise HTTPException(status_code=404, detail="Agent not found.")

        org_id = str(agent_row["org_id"])
        conn.execute(
            text(
                f"""
                INSERT INTO encrypted_provider_keys (id, org_id, provider, ciphertext, key_nonce)
                VALUES ({id_expr}, {org_expr}, :provider, :ciphertext, :nonce)
                ON CONFLICT (org_id, provider)
                DO UPDATE SET ciphertext = EXCLUDED.ciphertext, key_nonce = EXCLUDED.key_nonce
                """
            ),
            {
                "id": str(uuid4()),
                "org_id": org_id,
                "provider": payload.provider,
                "ciphertext": ciphertext,
                "nonce": nonce,
            },
        )
        if payload.max_daily_canary_spend_usd is not None:
            conn.execute(
                text(
                    f"UPDATE agents SET max_daily_canary_spend_usd = :cap WHERE id = {ag_expr}"
                ),
                {"cap": payload.max_daily_canary_spend_usd, "agent_id": agent_id},
            )

    return ProviderKeyStatus(provider=payload.provider, configured=True)


@router.get("/{agent_id}/keys", response_model=list[ProviderKeyStatus])
def list_provider_keys(agent_id: str, request: Request) -> list[ProviderKeyStatus]:
    """List configured BYOK providers for an agent's org (never returns secrets)."""
    engine: Engine = request.app.state.engine
    is_pg = _is_pg(engine)
    ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
    org_expr = "CAST(:org_id AS uuid)" if is_pg else ":org_id"

    with engine.connect() as conn:
        agent_row = conn.execute(
            text(f"SELECT org_id FROM agents WHERE id = {ag_expr}"),
            {"agent_id": agent_id},
        ).mappings().first()
        if not agent_row:
            raise HTTPException(status_code=404, detail="Agent not found.")

        rows = conn.execute(
            text(
                f"SELECT provider FROM encrypted_provider_keys WHERE org_id = {org_expr} ORDER BY provider"
            ),
            {"org_id": str(agent_row["org_id"])},
        ).mappings().all()

    return [ProviderKeyStatus(provider=str(r["provider"]), configured=True) for r in rows]
