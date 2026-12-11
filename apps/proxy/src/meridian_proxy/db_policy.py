"""Database-backed Layer 5 PolicyLookup with in-memory TTL cache and fail-open behavior."""

from __future__ import annotations

import asyncio
import time
from dataclasses import dataclass
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from cassette_schema import Provider

from meridian_proxy.routing import AgentRoutingPolicy


@dataclass
class _CacheEntry:
    policy: AgentRoutingPolicy | None
    expires_at: float


class SqlAlchemyPolicyLookup:
    """Async-safe PolicyLookup backed by PostgreSQL agents table with short TTL cache."""

    def __init__(self, database_url: str, *, ttl_seconds: float = 5.0) -> None:
        self._engine: Engine = create_engine(database_url, pool_pre_ping=True)
        self._ttl_seconds = ttl_seconds
        self._cache: dict[str, _CacheEntry] = {}

    def _fetch_sync(self, agent_id: str) -> AgentRoutingPolicy | None:
        with self._engine.connect() as conn:
            row = conn.execute(
                text(
                    """
                    SELECT circuit_breaker_enabled,
                           circuit_breaker_state,
                           fallback_route,
                           canary_rollout_pct
                    FROM agents
                    WHERE id = CAST(:agent_id AS uuid)
                    """
                ),
                {"agent_id": agent_id},
            ).mappings().first()

        if not row:
            return None

        fallback: dict[str, Any] = row["fallback_route"] or {}
        fb_provider_raw = fallback.get("provider")
        fb_provider = (
            Provider(fb_provider_raw)
            if fb_provider_raw in Provider._value2member_map_
            else None
        )
        return AgentRoutingPolicy(
            circuit_breaker_enabled=bool(row["circuit_breaker_enabled"]),
            circuit_breaker_state=str(row["circuit_breaker_state"]),
            fallback_provider=fb_provider,
            fallback_model=fallback.get("model"),
            fallback_base_url=fallback.get("base_url"),
            canary_rollout_pct=int(row["canary_rollout_pct"] or 0),
        )

    async def get_policy(self, agent_id: str) -> AgentRoutingPolicy | None:
        now = time.monotonic()
        cached = self._cache.get(agent_id)
        if cached and cached.expires_at > now:
            return cached.policy

        policy = await asyncio.to_thread(self._fetch_sync, agent_id)
        self._cache[agent_id] = _CacheEntry(policy=policy, expires_at=now + self._ttl_seconds)
        return policy
