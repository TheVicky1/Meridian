"""FastAPI fail-open async streaming proxy for OpenAI, Anthropic, and Gemini."""

from __future__ import annotations

import json as _json
import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import StreamingResponse

from cassette_schema import Provider

from meridian_proxy.adapters import (
    parse_anthropic_exchange,
    parse_gemini_exchange,
    parse_openai_exchange,
)
from meridian_proxy.config import ProxyConfig
from meridian_proxy.db_policy import PostgresExchangeSink, SqlAlchemyPolicyLookup
from meridian_proxy.recorder import ExchangeSink, InMemoryExchangeSink, schedule_record
from meridian_proxy.routing import NullPolicyLookup, PolicyLookup, resolve_route
from meridian_proxy.translate import translate_request_body, translate_subpath

logger = logging.getLogger("meridian.proxy.app")

HOP_BY_HOP_HEADERS = {
    "host",
    "content-length",
    "transfer-encoding",
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "upgrade",
}


def _filter_forward_headers(headers: dict[str, str]) -> dict[str, str]:
    """Strip hop-by-hop and Meridian-internal headers before forwarding upstream."""
    return {
        k: v
        for k, v in headers.items()
        if k.lower() not in HOP_BY_HOP_HEADERS and not k.lower().startswith("x-meridian-")
    }


def _extract_trace_id(headers: dict[str, str]) -> str | None:
    tp = headers.get("traceparent")
    if tp:
        parts = tp.split("-")
        if len(parts) >= 2 and len(parts[1]) == 32:
            return parts[1]
    return None


def _upstream_base(config: ProxyConfig, provider: Provider, override: str | None) -> str:
    if override:
        return override.rstrip("/")
    if provider == Provider.OPENAI:
        return config.openai_base_url.rstrip("/")
    if provider == Provider.ANTHROPIC:
        return config.anthropic_base_url.rstrip("/")
    if provider == Provider.GEMINI:
        return config.gemini_base_url.rstrip("/")
    return config.openai_base_url.rstrip("/")


def create_app(
    *,
    config: ProxyConfig | None = None,
    http_client: httpx.AsyncClient | None = None,
    sink: ExchangeSink | None = None,
    policy_lookup: PolicyLookup | None = None,
) -> FastAPI:
    """Create the Meridian Proxy FastAPI application with injectable dependencies."""
    cfg = config or ProxyConfig()
    db_url = os.environ.get("MERIDIAN_DATABASE_URL") or os.environ.get("DATABASE_URL")
    active_sink: ExchangeSink = sink or (
        PostgresExchangeSink(db_url) if db_url else InMemoryExchangeSink()
    )
    active_policy: PolicyLookup = policy_lookup or (
        SqlAlchemyPolicyLookup(db_url) if db_url else NullPolicyLookup()
    )
    owns_client = http_client is None

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        if owns_client:
            app.state.http_client = httpx.AsyncClient(
                timeout=httpx.Timeout(cfg.upstream_timeout_s),
                http2=True,
            )
        else:
            app.state.http_client = http_client
        try:
            yield
        finally:
            if owns_client:
                await app.state.http_client.aclose()

    app = FastAPI(title="Meridian Proxy", version="0.1.0", lifespan=lifespan)
    app.state.sink = active_sink
    if http_client is not None:
        app.state.http_client = http_client

    @app.get("/health")
    async def health() -> dict[str, str]:
        return {"status": "ok", "service": "meridian-proxy"}

    async def _handle_proxy(
        request: Request,
        agent_id: str,
        default_provider: Provider,
        subpath: str,
    ) -> Response:
        start_ns = time.perf_counter_ns()
        raw_body = await request.body()
        try:
            req_json: dict[str, Any] = await request.json() if raw_body else {}
        except Exception:
            req_json = {}

        req_headers = {k.lower(): v for k, v in request.headers.items()}
        session_id = req_headers.get("x-meridian-session-id")
        trace_id = _extract_trace_id(req_headers)

        route = await resolve_route(
            agent_id=agent_id,
            default_provider=default_provider,
            session_id=session_id,
            policy_lookup=active_policy,
            timeout_s=cfg.routing_lookup_timeout_s,
        )
        if (
            route.provider != default_provider or route.model_override
        ) and isinstance(req_json, dict) and req_json:
            req_json = translate_request_body(
                req_json,
                source_provider=default_provider,
                target_provider=route.provider,
                target_model=route.model_override,
            )
            raw_body = _json.dumps(req_json).encode("utf-8")

        base_url = _upstream_base(cfg, route.provider, route.upstream_base_url)
        resolved_subpath = translate_subpath(
            subpath, source_provider=default_provider, target_provider=route.provider
        )
        target_url = f"{base_url}/{resolved_subpath.lstrip('/')}"
        if request.url.query:
            target_url = f"{target_url}?{request.url.query}"

        forward_headers = _filter_forward_headers(dict(request.headers))
        is_stream = bool(req_json.get("stream")) or "streamGenerateContent" in subpath
        client: httpx.AsyncClient = request.app.state.http_client

        def _tee_exchange(raw_resp: bytes, resp_headers: dict[str, str]) -> None:
            latency_ms = int((time.perf_counter_ns() - start_ns) / 1_000_000)
            try:
                if route.provider == Provider.OPENAI:
                    ex = parse_openai_exchange(
                        agent_id=agent_id,
                        session_id=session_id,
                        otel_trace_id=trace_id,
                        request_body=req_json,
                        request_headers=req_headers,
                        response_headers=resp_headers,
                        raw_response=raw_resp,
                        is_stream=is_stream,
                        latency_ms=latency_ms,
                    )
                elif route.provider == Provider.ANTHROPIC:
                    ex = parse_anthropic_exchange(
                        agent_id=agent_id,
                        session_id=session_id,
                        otel_trace_id=trace_id,
                        request_body=req_json,
                        request_headers=req_headers,
                        response_headers=resp_headers,
                        raw_response=raw_resp,
                        is_stream=is_stream,
                        latency_ms=latency_ms,
                    )
                else:
                    model_id = str(req_json.get("model") or subpath.split(":")[0].split("/")[-1])
                    ex = parse_gemini_exchange(
                        agent_id=agent_id,
                        model_id=model_id,
                        session_id=session_id,
                        otel_trace_id=trace_id,
                        request_body=req_json,
                        request_headers=req_headers,
                        response_headers=resp_headers,
                        raw_response=raw_resp,
                        is_stream=is_stream,
                        latency_ms=latency_ms,
                    )
                schedule_record(active_sink, ex)
            except Exception as exc:
                logger.warning("Failed to parse/tee exchange (fail-open): %s", exc)

        if is_stream:
            upstream_req = client.build_request(
                method=request.method,
                url=target_url,
                headers=forward_headers,
                content=raw_body,
            )
            upstream_resp = await client.send(upstream_req, stream=True)
            resp_headers = {k.lower(): v for k, v in upstream_resp.headers.items()}
            out_headers = _filter_forward_headers(dict(upstream_resp.headers))
            buffer = bytearray()

            async def _stream_and_tee() -> AsyncIterator[bytes]:
                try:
                    async for chunk in upstream_resp.aiter_bytes():
                        if len(buffer) < cfg.max_capture_bytes:
                            remaining = cfg.max_capture_bytes - len(buffer)
                            buffer.extend(chunk[:remaining])
                        yield chunk
                finally:
                    await upstream_resp.aclose()
                    _tee_exchange(bytes(buffer), resp_headers)

            return StreamingResponse(
                _stream_and_tee(),
                status_code=upstream_resp.status_code,
                headers=out_headers,
                media_type=upstream_resp.headers.get("content-type", "text/event-stream"),
            )

        upstream_resp = await client.request(
            method=request.method,
            url=target_url,
            headers=forward_headers,
            content=raw_body,
        )
        resp_headers = {k.lower(): v for k, v in upstream_resp.headers.items()}
        _tee_exchange(upstream_resp.content, resp_headers)
        out_headers = _filter_forward_headers(dict(upstream_resp.headers))
        return Response(
            content=upstream_resp.content,
            status_code=upstream_resp.status_code,
            headers=out_headers,
            media_type=upstream_resp.headers.get("content-type", "application/json"),
        )

    @app.api_route("/a/{agent_id}/openai/v1/{subpath:path}", methods=["POST"])
    async def openai_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.OPENAI, subpath)

    @app.api_route("/a/{agent_id}/anthropic/v1/{subpath:path}", methods=["POST"])
    async def anthropic_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.ANTHROPIC, subpath)

    @app.api_route("/a/{agent_id}/gemini/v1beta/{subpath:path}", methods=["POST"])
    async def gemini_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.GEMINI, subpath)

    return app


app = create_app()
