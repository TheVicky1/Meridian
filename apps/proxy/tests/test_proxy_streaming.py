"""Integration tests for FastAPI proxy streaming, fail-open, key hygiene, and circuit breaker."""

import asyncio
import json

import httpx
import pytest

from cassette_schema import Provider

from meridian_proxy.app import create_app
from meridian_proxy.config import ProxyConfig
from meridian_proxy.recorder import InMemoryExchangeSink
from meridian_proxy.routing import AgentRoutingPolicy


class FailingSink:
    async def record(self, exchange) -> None:
        raise RuntimeError("Postgres is down!")


class FailingPolicyLookup:
    async def get_policy(self, agent_id: str):
        raise TimeoutError("Routing DB timed out!")


class TrippedPolicyLookup:
    async def get_policy(self, agent_id: str) -> AgentRoutingPolicy:
        return AgentRoutingPolicy(
            circuit_breaker_enabled=True,
            circuit_breaker_state="TRIPPED",
            fallback_provider=Provider.OPENAI,
            fallback_model="gpt-4.1-fallback",
            fallback_base_url="https://fallback.example.com/v1",
        )


@pytest.mark.asyncio
async def test_openai_streaming_passthrough_and_no_key_leak() -> None:
    seen_auth: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_auth.append(request.headers.get("authorization", ""))
        sse = (
            b'data: {"model":"gpt-4.1","choices":[{"delta":{"content":"Hello "}}]}\n\n'
            b'data: {"model":"gpt-4.1","choices":[{"delta":{"content":"world"},"finish_reason":"stop"}]}\n\n'
            b"data: [DONE]\n\n"
        )
        return httpx.Response(200, content=sse, headers={"content-type": "text/event-stream"})

    sink = InMemoryExchangeSink()
    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(openai_base_url="https://mock-openai.local/v1"),
        http_client=upstream_client,
        sink=sink,
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        resp = await client.post(
            "/a/ag_1/openai/v1/chat/completions",
            headers={
                "Authorization": "Bearer sk-live-secret-key",
                "X-Meridian-Session-Id": "sess_abc",
            },
            json={"model": "gpt-4.1", "stream": True, "messages": [{"role": "user", "content": "hi"}]},
        )

    await asyncio.sleep(0.05)
    await upstream_client.aclose()

    assert resp.status_code == 200
    assert seen_auth == ["Bearer sk-live-secret-key"]
    assert len(sink.items) == 1
    assert sink.items[0].assistant_content == "Hello world"
    assert "sk-live-secret-key" not in json.dumps(sink.items[0].__dict__, default=str)


@pytest.mark.asyncio
async def test_fail_open_when_sink_and_policy_fail() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"id": "msg_1", "model": "claude-sonnet-4-6", "content": [{"type": "text", "text": "OK"}], "usage": {"input_tokens": 5, "output_tokens": 2}},
        )

    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(anthropic_base_url="https://mock-anthropic.local/v1"),
        http_client=upstream_client,
        sink=FailingSink(),
        policy_lookup=FailingPolicyLookup(),
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        resp = await client.post(
            "/a/ag_1/anthropic/v1/messages",
            headers={"x-api-key": "sk-ant-live"},
            json={"model": "claude-sonnet-4-6", "messages": [{"role": "user", "content": "ping"}]},
        )

    await asyncio.sleep(0.05)
    await upstream_client.aclose()

    assert resp.status_code == 200
    assert resp.json()["content"][0]["text"] == "OK"


@pytest.mark.asyncio
async def test_circuit_breaker_tripped_rewrites_route_and_model() -> None:
    """Same-provider fallback: model + allow-listed base URL are rewritten."""
    seen_urls: list[str] = []
    seen_bodies: list[dict] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        body = json.loads(request.content.decode("utf-8"))
        seen_bodies.append(body)
        return httpx.Response(
            200,
            json={"model": body["model"], "choices": [{"message": {"content": "fallback ok"}, "finish_reason": "stop"}]},
        )

    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(fallback_host_allowlist=("fallback.example.com",)),
        http_client=upstream_client,
        sink=InMemoryExchangeSink(),
        policy_lookup=TrippedPolicyLookup(),
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        resp = await client.post(
            "/a/ag_1/openai/v1/chat/completions",
            json={"model": "gpt-4.1", "messages": [{"role": "user", "content": "hi"}]},
        )

    await asyncio.sleep(0.05)
    await upstream_client.aclose()

    assert resp.status_code == 200
    assert seen_urls[0] == "https://fallback.example.com/v1/chat/completions"
    assert seen_bodies[0]["model"] == "gpt-4.1-fallback"


@pytest.mark.asyncio
async def test_circuit_breaker_cross_provider_fallback_never_leaks_key() -> None:
    """A tripped breaker pointing Anthropic traffic at OpenAI must not send the
    customer's Anthropic key to OpenAI; the request stays on the original provider."""
    seen: list[tuple[str, str]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((str(request.url), request.headers.get("x-api-key", "")))
        return httpx.Response(
            200,
            json={"id": "msg_1", "model": "claude-sonnet-4-6", "content": [{"type": "text", "text": "OK"}], "usage": {"input_tokens": 1, "output_tokens": 1}},
        )

    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(
            anthropic_base_url="https://mock-anthropic.local/v1",
            fallback_host_allowlist=("fallback.example.com",),
        ),
        http_client=upstream_client,
        sink=InMemoryExchangeSink(),
        policy_lookup=TrippedPolicyLookup(),
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        resp = await client.post(
            "/a/ag_1/anthropic/v1/messages",
            headers={"x-api-key": "sk-ant-live-secret"},
            json={"model": "claude-sonnet-4-6", "messages": [{"role": "user", "content": "hi"}]},
        )

    await upstream_client.aclose()

    assert resp.status_code == 200
    assert resp.json()["content"][0]["text"] == "OK"
    assert seen == [("https://mock-anthropic.local/v1/messages", "sk-ant-live-secret")]


@pytest.mark.asyncio
async def test_gemini_endpoint_passthrough_and_tee() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "candidates": [{"content": {"parts": [{"text": "Gemini OK"}]}, "finishReason": "STOP"}],
                "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5, "thoughtsTokenCount": 12},
            },
        )

    sink = InMemoryExchangeSink()
    upstream_client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    app = create_app(
        config=ProxyConfig(gemini_base_url="https://mock-gemini.local/v1beta"),
        http_client=upstream_client,
        sink=sink,
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://meridian.local"
    ) as client:
        resp = await client.post(
            "/a/ag_gem/gemini/v1beta/models/gemini-2.5-pro:generateContent",
            headers={"x-goog-api-key": "AIza-live-secret"},
            json={"contents": [{"role": "user", "parts": [{"text": "hi"}]}]},
        )

    await asyncio.sleep(0.05)
    await upstream_client.aclose()

    assert resp.status_code == 200
    assert len(sink.items) == 1
    assert sink.items[0].provider == Provider.GEMINI
    assert sink.items[0].thinking_tokens == 12
    assert "AIza-live-secret" not in json.dumps(sink.items[0].__dict__, default=str)
