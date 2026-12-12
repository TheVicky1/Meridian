"""Database-backed Layer 5 PolicyLookup with in-memory TTL cache and fail-open behavior."""

from __future__ import annotations

import asyncio
import json
import re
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
        is_pg = self._engine.dialect.name == "postgresql"
        id_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
        with self._engine.connect() as conn:
            row = conn.execute(
                text(
                    f"""
                    SELECT circuit_breaker_enabled,
                           circuit_breaker_state,
                           fallback_route,
                           canary_rollout_pct
                    FROM agents
                    WHERE id = {id_expr}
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


_PII_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("API_KEY", re.compile(r"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{12,}|AIza[0-9A-Za-z_-]{20,})\b")),
    ("EMAIL", re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")),
    ("SSN", re.compile(r"\b\d{3}-\d{2}-\d{4}\b")),
    ("PHONE", re.compile(r"(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b")),
]


def _scrub_inline(value: Any, mapping: dict[str, str], counters: dict[str, int]) -> Any:
    if isinstance(value, str):
        out = value
        for kind, pattern in _PII_PATTERNS:
            def _sub(m: re.Match[str], k: str = kind) -> str:
                raw = m.group(0)
                if raw not in mapping:
                    counters[k] = counters.get(k, 0) + 1
                    mapping[raw] = f"<<{k}_{counters[k]}>>"
                return mapping[raw]

            out = pattern.sub(_sub, out)
        return out
    if isinstance(value, list):
        return [_scrub_inline(v, mapping, counters) for v in value]
    if isinstance(value, dict):
        return {k: _scrub_inline(v, mapping, counters) for k, v in value.items()}
    return value


class PostgresExchangeSink:
    """Out-of-band ExchangeSink persisting PII-scrubbed RecordedExchange to Postgres sessions."""

    def __init__(self, database_url: str, *, default_retention_days: int = 7) -> None:
        self._engine: Engine = create_engine(database_url, pool_pre_ping=True)
        self._default_retention_days = default_retention_days

    def _write_sync(self, exchange: RecordedExchange) -> None:
        session_uuid = str(uuid4())
        ext_id = exchange.external_session_id or session_uuid
        pii_map: dict[str, str] = {}
        pii_counters: dict[str, int] = {}

        scrubbed_content = (
            _scrub_inline(exchange.assistant_content, pii_map, pii_counters)
            if exchange.assistant_content
            else None
        )
        tcs = [
            ToolCall(
                id=str(tc.get("id", f"tc_{i}")),
                name=str(tc.get("name", "unknown")),
                arguments=_scrub_inline(tc.get("arguments") or {}, pii_map, pii_counters),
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
                    content=scrubbed_content,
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
        is_pg = self._engine.dialect.name == "postgresql"
        expires_val: datetime | str = expires_at if is_pg else expires_at.isoformat()
        id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
        ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
        snap_expr = "CAST(:snap AS jsonb)" if is_pg else ":snap"
        cas_expr = "CAST(:cassette AS jsonb)" if is_pg else ":cassette"

        with self._engine.begin() as conn:
            conn.execute(
                text(
                    f"""
                    INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at)
                    VALUES ({id_expr}, {ag_expr}, :ext_id, {snap_expr}, {cas_expr}, false, :expires_at)
                    """
                ),
                {
                    "id": session_uuid,
                    "agent_id": exchange.agent_id,
                    "ext_id": ext_id,
                    "snap": exchange.stack_snapshot.model_dump_json(),
                    "cassette": cassette.model_dump_json(),
                    "expires_at": expires_val,
                },
            )

    async def record(self, exchange: RecordedExchange) -> None:
        await asyncio.to_thread(self._write_sync, exchange)
