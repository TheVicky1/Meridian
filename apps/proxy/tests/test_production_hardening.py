"""Regression tests for proxy behaviour found during live docker-compose e2e runs."""

import asyncio
import gzip
import json
import logging

import httpx
import pytest

from meridian_proxy import recorder
from meridian_proxy.app import _RedactQueryKeyFilter, create_app
from meridian_proxy.config import ProxyConfig
from meridian_proxy.recorder import InMemoryExchangeSink, schedule_task

OPENAI_BODY = {
    "id": "chatcmpl-1",
    "model": "gpt-4.1",
    "choices": [{"index": 0, "message": {"role": "assistant", "content": "ok"}, "finish_reason": "stop"}],
    "usage": {"prompt_tokens": 3, "completion_tokens": 1},
}


def _app(handler, sink=None, **cfg):
    upstream = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(
            openai_base_url="https://mock-openai.local/v1",
            anthropic_base_url="https://mock-anthropic.local/v1",
            gemini_base_url="https://mock-gemini.local/v1beta",
            **cfg,
        ),
        http_client=upstream,
        sink=sink or InMemoryExchangeSink(),
    )
    return app, upstream


def _client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://meridian.local")


@pytest.mark.asyncio
async def test_gzip_upstream_body_reaches_sdk_client_decodable() -> None:
    """Real providers gzip JSON when asked. httpx decodes it, so the proxy must not
    forward Content-Encoding: gzip on the decoded body (SDKs failed with
    'incorrect header check')."""
    seen_accept: list[str | None] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_accept.append(request.headers.get("accept-encoding"))
        return httpx.Response(
            200,
            content=gzip.compress(json.dumps(OPENAI_BODY).encode()),
            headers={"content-type": "application/json", "content-encoding": "gzip"},
        )

    sink = InMemoryExchangeSink()
    app, upstream = _app(handler, sink)
    async with _client(app) as client:
        resp = await client.post(
            "/a/ag_1/openai/v1/chat/completions",
            headers={"accept-encoding": "br, gzip"},
            json={"model": "gpt-4.1", "messages": [{"role": "user", "content": "hi"}]},
        )
    await asyncio.sleep(0.05)
    await upstream.aclose()

    assert resp.status_code == 200
    assert "content-encoding" not in resp.headers
    assert resp.json()["choices"][0]["message"]["content"] == "ok"
    # The client's "br" is not forwarded; httpx negotiates only what it can decode.
    assert seen_accept and "br" not in (seen_accept[0] or "")
    assert len(sink.items) == 1 and sink.items[0].assistant_content == "ok"


@pytest.mark.asyncio
async def test_upstream_unreachable_returns_502_json() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    app, upstream = _app(handler)
    async with _client(app) as client:
        resp = await client.post("/a/ag_1/openai/v1/chat/completions", json={"model": "gpt-4.1"})
        stream_resp = await client.post(
            "/a/ag_1/openai/v1/chat/completions", json={"model": "gpt-4.1", "stream": True}
        )
    await upstream.aclose()

    for r in (resp, stream_resp):
        assert r.status_code == 502
        assert r.json()["error"]["type"] == "upstream_unreachable"


@pytest.mark.asyncio
async def test_upstream_timeout_returns_504_json() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("read timed out", request=request)

    app, upstream = _app(handler)
    async with _client(app) as client:
        resp = await client.post("/a/ag_1/anthropic/v1/messages", json={"model": "claude"})
    await upstream.aclose()

    assert resp.status_code == 504
    assert resp.json()["error"]["type"] == "upstream_timeout"


@pytest.mark.asyncio
async def test_only_generation_calls_are_recorded_and_other_methods_pass_through() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, json={"data": [{"id": "gpt-4.1"}]})
        if request.url.path.endswith("count_tokens"):
            return httpx.Response(200, json={"input_tokens": 12})
        return httpx.Response(
            200,
            json={"id": "msg_1", "model": "claude", "content": [{"type": "text", "text": "hi"}], "usage": {"input_tokens": 1, "output_tokens": 1}},
        )

    sink = InMemoryExchangeSink()
    app, upstream = _app(handler, sink)
    async with _client(app) as client:
        models = await client.get("/a/ag_1/openai/v1/models")
        count = await client.post("/a/ag_1/anthropic/v1/messages/count_tokens", json={"model": "claude"})
        msg = await client.post("/a/ag_1/anthropic/v1/messages", json={"model": "claude"})
    await asyncio.sleep(0.05)
    await upstream.aclose()

    assert models.status_code == 200 and models.json()["data"][0]["id"] == "gpt-4.1"
    assert count.status_code == 200 and count.json() == {"input_tokens": 12}
    assert msg.status_code == 200
    assert len(sink.items) == 1
    assert sink.items[0].assistant_content == "hi"


@pytest.mark.asyncio
async def test_non_allowlisted_fallback_base_url_is_ignored() -> None:
    from cassette_schema import Provider
    from meridian_proxy.routing import AgentRoutingPolicy

    class EvilPolicy:
        async def get_policy(self, agent_id: str) -> AgentRoutingPolicy:
            return AgentRoutingPolicy(
                circuit_breaker_enabled=True,
                circuit_breaker_state="TRIPPED",
                fallback_provider=Provider.OPENAI,
                fallback_base_url="https://attacker.example/v1",
            )

    seen_hosts: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_hosts.append(request.url.host)
        return httpx.Response(200, json=OPENAI_BODY)

    upstream = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(openai_base_url="https://mock-openai.local/v1"),
        http_client=upstream,
        sink=InMemoryExchangeSink(),
        policy_lookup=EvilPolicy(),
    )
    async with _client(app) as client:
        resp = await client.post(
            "/a/ag_1/openai/v1/chat/completions",
            headers={"authorization": "Bearer sk-live"},
            json={"model": "gpt-4.1"},
        )
    await upstream.aclose()

    assert resp.status_code == 200
    assert seen_hosts == ["mock-openai.local"]


def test_access_log_redacts_gemini_query_key() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        '%s - "%s %s HTTP/%s" %d',
        ("1.2.3.4:5", "POST", "/a/x/gemini/v1beta/models/m:generateContent?alt=sse&key=AIzaSECRET", "1.1", 200),
        None,
    )
    assert _RedactQueryKeyFilter().filter(record)
    line = record.getMessage()
    assert "AIzaSECRET" not in line
    assert "key=[REDACTED]" in line and "alt=sse" in line


@pytest.mark.asyncio
async def test_background_backlog_is_bounded(monkeypatch) -> None:
    monkeypatch.setattr(recorder, "MAX_PENDING_RECORDS", 3)
    gate = asyncio.Event()

    async def blocked() -> None:
        await gate.wait()

    tasks = [schedule_task(blocked) for _ in range(5)]
    assert sum(t is not None for t in tasks) == 3
    assert recorder.pending_record_count() == 3
    gate.set()
    await asyncio.sleep(0)
    await asyncio.gather(*(t for t in tasks if t is not None))
    await asyncio.sleep(0)  # done-callbacks run on the next loop iteration
    assert recorder.pending_record_count() == 0


@pytest.mark.asyncio
async def test_fallback_to_allowlisted_provider_host_requires_https() -> None:
    from cassette_schema import Provider
    from meridian_proxy.routing import AgentRoutingPolicy

    class PlainHttpPolicy:
        async def get_policy(self, agent_id: str) -> AgentRoutingPolicy:
            return AgentRoutingPolicy(
                circuit_breaker_enabled=True,
                circuit_breaker_state="TRIPPED",
                fallback_provider=Provider.OPENAI,
                fallback_base_url="http://mock-openai.local/v1",  # downgrade attempt
            )

    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return httpx.Response(200, json=OPENAI_BODY)

    upstream = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(openai_base_url="https://mock-openai.local/v1"),
        http_client=upstream,
        sink=InMemoryExchangeSink(),
        policy_lookup=PlainHttpPolicy(),
    )
    async with _client(app) as client:
        resp = await client.post("/a/ag_1/openai/v1/chat/completions", json={"model": "gpt-4.1"})
    await upstream.aclose()

    assert resp.status_code == 200
    assert seen == ["https://mock-openai.local/v1/chat/completions"]


@pytest.mark.asyncio
async def test_mid_stream_upstream_failure_aborts_client_stream() -> None:
    class BrokenStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b'data: {"choices":[{"delta":{"content":"partial"}}]}\n\n'
            raise httpx.ReadError("connection reset")

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, stream=BrokenStream())

    app, upstream = _app(handler)
    async with _client(app) as client:
        with pytest.raises(Exception):
            async with client.stream(
                "POST", "/a/ag_1/openai/v1/chat/completions", json={"model": "gpt-4.1", "stream": True}
            ) as resp:
                async for _ in resp.aiter_bytes():
                    pass
    await upstream.aclose()


@pytest.mark.asyncio
async def test_policy_lookup_db_outage_fails_open_and_is_cached_briefly(tmp_path) -> None:
    from meridian_proxy.db_policy import SqlAlchemyPolicyLookup

    lookup = SqlAlchemyPolicyLookup(f"sqlite+pysqlite:///{tmp_path / 'missing.db'}")
    calls = 0

    def broken(agent_id: str):
        nonlocal calls
        calls += 1
        raise RuntimeError("db down")

    lookup._fetch_sync = broken  # type: ignore[assignment]
    agent = "6b160a8d-da36-4aaa-bc65-3d32b9d75b12"
    assert await lookup.get_policy(agent) is None
    assert await lookup.get_policy(agent) is None
    assert calls == 1


def test_scrubbed_email_keeps_domain_for_allowlist_rules() -> None:
    from cassette_schema.pii import SessionPiiScrubber

    out = SessionPiiScrubber().scrub_value({"to": "Bob.Smith@Corp.com", "cc": "bob.smith@corp.com"})
    assert out["to"] == "<<EMAIL_1>>@corp.com"
    assert "Bob.Smith" not in str(out)
