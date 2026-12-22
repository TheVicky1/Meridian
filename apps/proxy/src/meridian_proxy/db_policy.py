"""Database-backed Layer 5 PolicyLookup with in-memory TTL cache and fail-open behavior."""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine

from cassette_schema import OpenCassetteV1, Provider, Step, StepRole, ToolCall
from cassette_schema.pii import SessionPiiScrubber

from meridian_proxy.recorder import RecordedExchange
from meridian_proxy.routing import AgentRoutingPolicy

logger = logging.getLogger("meridian.proxy.db")



def psycopg_url(url: str) -> str:
    """Use psycopg 3 for plain postgres:// and postgresql:// URLs.

    Managed Postgres hosts (Render, Heroku, Railway) hand out those schemes; SQLAlchemy
    maps them to psycopg2, which Meridian does not install.
    """
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            return "postgresql+psycopg://" + url[len(prefix):]
    return url


def _make_engine(database_url: str) -> Engine:
    """Engine for the inline proxy: short connect timeout, and never echo bound
    parameters (cassette content) into exception messages or logs."""
    database_url = psycopg_url(database_url)
    connect_args: dict[str, Any] = {}
    if database_url.startswith("postgresql"):
        connect_args["connect_timeout"] = 3
    return create_engine(
        database_url,
        pool_pre_ping=True,
        pool_timeout=5,
        hide_parameters=True,
        connect_args=connect_args,
    )


def parse_fallback_route(raw: Any) -> dict[str, Any]:
    """Normalise agents.fallback_route into {provider, model, base_url}.

    Accepts the JSONB object form, a JSON string of it, or the dashboard's
    "provider/model" shorthand (e.g. "openai/gpt-5.2").
    """
    if not raw:
        return {}
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except ValueError:
            parsed = raw
        if isinstance(parsed, dict):
            return parsed
        if isinstance(parsed, str) and "/" in parsed:
            provider, _, model = parsed.partition("/")
            return {"provider": provider.strip().lower(), "model": model.strip() or None}
    return {}


def is_valid_agent_id(agent_id: str) -> bool:
    """Agent ids are UUIDs (agents.id). Anything else cannot be a real agent."""
    try:
        uuid.UUID(agent_id)
    except (ValueError, AttributeError, TypeError):
        return False
    return True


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
        self._engine: Engine = _make_engine(database_url)
        self._ttl_seconds = ttl_seconds
        self._max_entries = max_entries
        self._cache: dict[str, _CacheEntry] = {}
        self._inflight: dict[str, asyncio.Task[AgentRoutingPolicy | None]] = {}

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

        fallback = parse_fallback_route(row["fallback_route"])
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
        if not is_valid_agent_id(agent_id):
            return None
        now = time.monotonic()
        cached = self._cache.get(agent_id)
        if cached and cached.expires_at > now:
            return cached.policy

        # The caller wraps this in a short wait_for(). Run the fetch in its own task and
        # shield it, so a caller timeout does not cancel the cache write: the next request
        # then hits a warm cache instead of starting yet another DB round-trip.
        task = self._inflight.get(agent_id)
        if task is None:
            task = asyncio.create_task(self._refresh(agent_id))
            self._inflight[agent_id] = task
            task.add_done_callback(lambda _t, k=agent_id: self._inflight.pop(k, None))
        return await asyncio.shield(task)

    async def _refresh(self, agent_id: str) -> AgentRoutingPolicy | None:
        ttl = self._ttl_seconds
        try:
            policy = await asyncio.to_thread(self._fetch_sync, agent_id)
        except Exception as exc:
            # Fail open with "no policy" and cache that briefly, so a database outage
            # does not start a new (up to 3 s) lookup thread for every request. Handling
            # it here also avoids "Task exception was never retrieved" after the caller
            # has already timed out.
            logger.warning("Policy lookup failed (fail-open): %s", type(exc).__name__)
            policy, ttl = None, min(self._ttl_seconds, 2.0)
        now = time.monotonic()
        if len(self._cache) >= self._max_entries:
            # Evict expired entries first, then oldest entry if still at capacity
            expired = [k for k, v in self._cache.items() if v.expires_at <= now]
            for k in expired:
                del self._cache[k]
            if len(self._cache) >= self._max_entries:
                oldest_key = next(iter(self._cache))
                del self._cache[oldest_key]
        self._cache[agent_id] = _CacheEntry(policy=policy, expires_at=now + ttl)
        return policy


class PostgresExchangeSink:
    """Out-of-band ExchangeSink persisting PII-scrubbed RecordedExchange to Postgres sessions."""

    def __init__(self, database_url: str, *, default_retention_days: int = 7) -> None:
        self._engine: Engine = _make_engine(database_url)
        self._default_retention_days = default_retention_days

    def _retention_days(self, conn: Any, agent_id: str, is_pg: bool) -> int | None:
        """Retention comes from the agent's organization plan (free 7 / pro 30 / enterprise 365).

        Returns None when the agent does not exist, so traffic for unknown agent ids is
        forwarded (fail-open) but never written to the database.
        """
        ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
        row = conn.execute(
            text(
                f"""
                SELECT o.retention_days
                FROM agents a JOIN organizations o ON o.id = a.org_id
                WHERE a.id = {ag_expr}
                """
            ),
            {"agent_id": exchange_agent_id(agent_id)},
        ).first()
        if row is None:
            return None
        return int(row[0] or self._default_retention_days)

    def _write_sync(self, exchange: RecordedExchange) -> None:
        if not is_valid_agent_id(exchange.agent_id):
            logger.info("Skipping capture for non-UUID agent id (request was still forwarded).")
            return
        session_uuid = str(uuid.uuid4())
        ext_id = exchange.external_session_id or session_uuid
        scrubber = SessionPiiScrubber()

        scrubbed_content = (
            scrubber.scrub_value(exchange.assistant_content)
            if exchange.assistant_content
            else None
        )
        tcs = [
            ToolCall(
                id=str(tc.get("id", f"tc_{i}")),
                name=str(tc.get("name", "unknown")),
                arguments=scrubber.scrub_value(tc.get("arguments") or {}),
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
        is_pg = self._engine.dialect.name == "postgresql"
        id_expr = "CAST(:id AS uuid)" if is_pg else ":id"
        ag_expr = "CAST(:agent_id AS uuid)" if is_pg else ":agent_id"
        snap_expr = "CAST(:snap AS jsonb)" if is_pg else ":snap"
        cas_expr = "CAST(:cassette AS jsonb)" if is_pg else ":cassette"

        with self._engine.begin() as conn:
            retention_days = self._retention_days(conn, exchange.agent_id, is_pg)
            if retention_days is None:
                logger.info("Skipping capture for unknown agent (request was still forwarded).")
                return
            expires_at = datetime.now(timezone.utc) + timedelta(days=retention_days)
            expires_val: datetime | str = expires_at if is_pg else expires_at.isoformat()
            conn.execute(
                text(
                    f"""
                    INSERT INTO sessions (id, agent_id, external_session_id, stack_snapshot, cassette, is_golden, expires_at)
                    VALUES ({id_expr}, {ag_expr}, :ext_id, {snap_expr}, {cas_expr}, false, :expires_at)
                    """
                ),
                {
                    "id": session_uuid,
                    "agent_id": exchange_agent_id(exchange.agent_id),
                    "ext_id": ext_id,
                    "snap": exchange.stack_snapshot.model_dump_json(),
                    "cassette": cassette.model_dump_json(),
                    "expires_at": expires_val,
                },
            )

    async def record(self, exchange: RecordedExchange) -> None:
        await asyncio.to_thread(self._write_sync, exchange)


def exchange_agent_id(agent_id: str) -> str:
    """Canonical lowercase UUID text, so SQLite (TEXT ids) and Postgres (uuid) match alike."""
    return str(uuid.UUID(agent_id))
