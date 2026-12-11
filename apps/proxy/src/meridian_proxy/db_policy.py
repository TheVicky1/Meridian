"""Database-backed Layer 5 PolicyLookup with in-memory TTL cache and fail-open behavior."""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any
from uuid import uuid4

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from cassette_schema import OpenCassetteV1, Provider, Step, StepRole, ToolCall

from meridian_proxy.recorder import RecordedExchange
from meridian_proxy.routing import AgentRoutingPolicy


@dataclass
class _CacheEntry:
    policy: AgentRoutingPolicy | None
    expires_at: float


class SqlAlchemyPolicyLookup:
    """Async-safe PolicyLookup backed by PostgreSQL agents table with short TTL cache."""

    def __init__(
        self,
        database_url: str,
        *,
        ttl_seconds: float = 5.0,
        max_entries: int = 10_000,
    ) -> None:
        self._engine: Engine = create_engine(database_url, pool_pre_ping=True)
        self._ttl_seconds = ttl_seconds
        self._max_entries = max_entries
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
        if len(self._cache) >= self._max_entries:
            # Evict expired entries first, then oldest entry if still at capacity
            expired = [k for k, v in self._cache.items() if v.expires_at <= now]
            for k in expired:
                del self._cache[k]
            if len(self._cache) >= self._max_entries:
                oldest_key = next(iter(self._cache))
                del self._cache[oldest_key]
        self._cache[agent_id] = _CacheEntry(policy=policy, expires_at=now + self._ttl_seconds)
        return policy


class PostgresExchangeSink:
    """Out-of-band ExchangeSink persisting RecordedExchange to Postgres sessions table."""

    def __init__(self, database_url: str, *, default_retention_days: int = 7) -> None:
        self._engine: Engine = create_engine(database_url, pool_pre_ping=True)
        self._default_retention_days = default_retention_days

    def _write_sync(self, exchange: RecordedExchange) -> None:
        session_uuid = str(uuid4())
        ext_id = exchange.external_session_id or session_uuid
        tcs = [
            ToolCall(
                id=str(tc.get("id", f"tc_{i}")),
                name=str(tc.get("name", "unknown")),
                arguments=tc.get("arguments") or {},
            )
            for i, tc in enumerate(exchange.tool_calls)
        ]
        cassette = OpenCassetteV1(
            session_id=ext_id,
            agent_id=exchange.agent_id,
            otel_trace_id=exchange.otel_trace_id,
            stack_snapshot=exchange.stack_snapshot,
            steps=[
                Step(
                    step_index=0,
                    role=StepRole.ASSISTANT,
                    content=exchange.assistant_content or None,
                    thinking_tokens=exchange.thinking_tokens,
                    input_tokens=exchange.input_tokens,
                    output_tokens=exchange.output_tokens,
                    cache_read_tokens=exchange.cache_read_tokens,
                    cache_write_tokens=exchange.cache_write_tokens,
                    tool_calls=tcs,
                    stop_reason=exchange.stop_reason,
                    error=exchange.error,
                    latency_ms=exchange.latency_ms,
                )
            ],
        )
        expires_at = datetime.now(timezone.utc) + timedelta(days=self._default_retention_days)
        with self._engine.begin() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at)
                    VALUES (:id, :agent_id, :ext_id, :snap, :cassette, false, :expires_at)
                    """
                ),
                {
                    "id": session_uuid,
                    "agent_id": exchange.agent_id,
                    "ext_id": ext_id,
                    "snap": exchange.stack_snapshot.model_dump_json(),
                    "cassette": cassette.model_dump_json(),
                    "expires_at": expires_at,
                },
            )

    async def record(self, exchange: RecordedExchange) -> None:
        await asyncio.to_thread(self._write_sync, exchange)
