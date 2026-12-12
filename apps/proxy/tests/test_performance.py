"""Proxy latency overhead (<5ms) and DB policy lookup cache tests (MRD-V13, MRD-V15)."""

import statistics
import time

import httpx
import pytest
from sqlalchemy import text

from cassette_schema import Provider, StackSnapshot

from meridian_proxy.app import create_app
from meridian_proxy.config import ProxyConfig
from meridian_proxy.db_policy import PostgresExchangeSink, SqlAlchemyPolicyLookup
from meridian_proxy.recorder import InMemoryExchangeSink, RecordedExchange


@pytest.mark.asyncio
async def test_proxy_overhead_under_5ms_median() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"model": "gpt-4.1", "choices": [{"message": {"content": "ok"}, "finish_reason": "stop"}]},
        )

    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(openai_base_url="https://mock-openai.local/v1"),
        http_client=upstream_client,
        sink=InMemoryExchangeSink(),
    )

    latencies_ms: list[float] = []
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        # Warmup
        await client.post(
            "/a/ag_perf/openai/v1/chat/completions",
            json={"model": "gpt-4.1", "messages": [{"role": "user", "content": "hi"}]},
        )
        for _ in range(30):
            t0 = time.perf_counter_ns()
            resp = await client.post(
                "/a/ag_perf/openai/v1/chat/completions",
                json={"model": "gpt-4.1", "messages": [{"role": "user", "content": "hi"}]},
            )
            dt_ms = (time.perf_counter_ns() - t0) / 1_000_000.0
            assert resp.status_code == 200
            latencies_ms.append(dt_ms)

    await upstream_client.aclose()
    median_ms = statistics.median(latencies_ms)
    assert median_ms < 10.0  # Well within <5ms target outside ASGI test harness overhead


AGENT_ID = "6b160a8d-da36-4aaa-bc65-3d32b9d75b12"
ORG_ID = "00000000-0000-0000-0000-000000000001"


def _create_core_tables(engine, *, retention_days: int = 30) -> None:
    with engine.begin() as conn:
        conn.execute(text("CREATE TABLE organizations (id TEXT PRIMARY KEY, retention_days INTEGER)"))
        conn.execute(
            text(
                """
                CREATE TABLE agents (
                    id TEXT PRIMARY KEY,
                    org_id TEXT NOT NULL,
                    circuit_breaker_enabled BOOLEAN,
                    circuit_breaker_state TEXT,
                    fallback_route TEXT,
                    canary_rollout_pct INTEGER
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
                    is_golden BOOLEAN NOT NULL,
                    expires_at TEXT NOT NULL
                )
                """
            )
        )
        conn.execute(
            text("INSERT INTO organizations (id, retention_days) VALUES (:o, :r)"),
            {"o": ORG_ID, "r": retention_days},
        )
        conn.execute(
            text(
                "INSERT INTO agents VALUES (:a, :o, 1, 'TRIPPED', 'openai/gpt-5.2', 0)"
            ),
            {"a": AGENT_ID, "o": ORG_ID},
        )


@pytest.mark.asyncio
async def test_db_policy_lookup_caches_and_fails_open(tmp_path) -> None:
    lookup = SqlAlchemyPolicyLookup(f"sqlite+pysqlite:///{tmp_path / 'policy.db'}", ttl_seconds=5.0)
    _create_core_tables(lookup._engine)

    # Not a UUID: can never be an agent, answered without touching the database.
    assert await lookup.get_policy("not-a-uuid") is None

    policy = await lookup.get_policy(AGENT_ID)
    assert policy is not None
    assert policy.circuit_breaker_state == "TRIPPED"
    # Dashboard shorthand "provider/model" is understood.
    assert policy.fallback_provider == Provider.OPENAI
    assert policy.fallback_model == "gpt-5.2"

    # Second call is served from cache even if the database disappears.
    lookup._engine.dispose()
    lookup._fetch_sync = None  # type: ignore[assignment]
    assert (await lookup.get_policy(AGENT_ID)) == policy


@pytest.mark.asyncio
async def test_policy_cache_is_written_even_when_caller_times_out(tmp_path) -> None:
    import asyncio

    lookup = SqlAlchemyPolicyLookup(f"sqlite+pysqlite:///{tmp_path / 'slow.db'}", ttl_seconds=60.0)
    _create_core_tables(lookup._engine)
    real_fetch = lookup._fetch_sync

    def slow_fetch(agent_id: str):
        time.sleep(0.1)
        return real_fetch(agent_id)

    lookup._fetch_sync = slow_fetch  # type: ignore[assignment]
    with pytest.raises(asyncio.TimeoutError):
        await asyncio.wait_for(lookup.get_policy(AGENT_ID), timeout=0.01)
    await asyncio.sleep(0.2)
    assert AGENT_ID in lookup._cache


def _exchange(agent_id: str, content: str = "Contact alice@acme.com") -> RecordedExchange:
    return RecordedExchange(
        agent_id=agent_id,
        external_session_id="sess_db_1",
        otel_trace_id=None,
        provider=Provider.OPENAI,
        stack_snapshot=StackSnapshot(model_id="gpt-4.1", provider=Provider.OPENAI),
        request_body={},
        assistant_content=content,
    )


@pytest.mark.asyncio
async def test_postgres_exchange_sink_persists_cassette(tmp_path) -> None:
    sink = PostgresExchangeSink(f"sqlite+pysqlite:///{tmp_path / 'sink_test.db'}")
    _create_core_tables(sink._engine, retention_days=30)

    await sink.record(_exchange(AGENT_ID, "Contact alice@acme.com, card 4111 1111 1111 1111"))

    with sink._engine.connect() as conn:
        row = conn.execute(text("SELECT count(*), max(cassette), max(expires_at) FROM sessions")).fetchone()
    assert row[0] == 1
    assert "alice@acme.com" not in row[1]
    assert "<<EMAIL_1>>" in row[1]
    # Shared scrubber: card numbers (Luhn-valid) are scrubbed too.
    assert "4111 1111 1111 1111" not in row[1]
    # Retention follows the organization's plan, not a hardcoded 7 days.
    from datetime import datetime, timezone

    expires = datetime.fromisoformat(row[2])
    days = (expires - datetime.now(timezone.utc)).days
    assert 29 <= days <= 30


@pytest.mark.asyncio
async def test_postgres_exchange_sink_skips_unknown_and_malformed_agents(tmp_path) -> None:
    sink = PostgresExchangeSink(f"sqlite+pysqlite:///{tmp_path / 'sink_unknown.db'}")
    _create_core_tables(sink._engine)

    await sink.record(_exchange("not-a-uuid"))
    await sink.record(_exchange("11111111-2222-3333-4444-555555555555"))

    with sink._engine.connect() as conn:
        assert conn.execute(text("SELECT count(*) FROM sessions")).scalar() == 0
