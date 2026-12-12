"""FastAPI fail-open async streaming proxy for OpenAI, Anthropic, and Gemini."""

from __future__ import annotations

import asyncio
import json as _json
import logging
import os
import re
import time
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse

from cassette_schema import Provider

from meridian_proxy.adapters import (
    parse_anthropic_exchange,
    parse_gemini_exchange,
    parse_openai_exchange,
)
from meridian_proxy.config import ProxyConfig
from meridian_proxy.db_policy import PostgresExchangeSink, SqlAlchemyPolicyLookup
from meridian_proxy.recorder import (
    ExchangeSink,
    InMemoryExchangeSink,
    RecordedExchange,
    schedule_task,
)
from meridian_proxy.routing import NullPolicyLookup, PolicyLookup, RouteDecision, resolve_route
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


# httpx transparently decompresses upstream bodies, so the proxy must not forward the
# client's Accept-Encoding (httpx negotiates encodings it can decode on its own) and must
# not pass Content-Encoding back to the client on an already-decoded body. Forwarding it
# made every gzip-capable SDK (openai-python, anthropic-python, curl --compressed) fail
# with "incorrect header check" on non-streaming calls.
_REQUEST_DROP_HEADERS = HOP_BY_HOP_HEADERS | {"accept-encoding"}
_RESPONSE_DROP_HEADERS = HOP_BY_HOP_HEADERS | {"content-encoding"}

# Only generation calls become recorded sessions. Token counting, embeddings, model
# listing etc. are passed through untouched but not teed.
_TEE_PATTERNS: dict[Provider, re.Pattern[str]] = {
    Provider.OPENAI: re.compile(r"^/?chat/completions/?$"),
    Provider.ANTHROPIC: re.compile(r"^/?messages/?$"),
    Provider.GEMINI: re.compile(r"^/?models/[^/]+:(generateContent|streamGenerateContent)$"),
}

_KEY_IN_QUERY = re.compile(r"((?:^|[?&])key=)[^&\s]+", re.IGNORECASE)


class _RedactQueryKeyFilter(logging.Filter):
    """Redact Gemini's ?key=... API key from uvicorn access log lines."""

    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            redacted = _KEY_IN_QUERY.sub(r"\1[REDACTED]", args[2])
            if redacted != args[2]:
                record.args = (*args[:2], redacted, *args[3:])
        return True


def _install_access_log_redaction() -> None:
    access_logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, _RedactQueryKeyFilter) for f in access_logger.filters):
        access_logger.addFilter(_RedactQueryKeyFilter())


def _filter_forward_headers(headers: dict[str, str]) -> dict[str, str]:
    """Strip hop-by-hop, encoding and Meridian-internal headers before forwarding upstream."""
    return {
        k: v
        for k, v in headers.items()
        if k.lower() not in _REQUEST_DROP_HEADERS and not k.lower().startswith("x-meridian-")
    }


def _filter_response_headers(headers: dict[str, str]) -> dict[str, str]:
    """Strip hop-by-hop and Content-Encoding (body is already decoded by httpx)."""
    return {k: v for k, v in headers.items() if k.lower() not in _RESPONSE_DROP_HEADERS}


def _upstream_error(status_code: int, kind: str, message: str) -> JSONResponse:
    """Provider-style JSON error so SDK clients surface a readable message and can retry."""
    return JSONResponse(
        status_code=status_code,
        content={"error": {"type": kind, "message": message, "source": "meridian-proxy"}},
    )


def _extract_trace_id(headers: dict[str, str]) -> str | None:
    tp = headers.get("traceparent")
    if tp:
        parts = tp.split("-")
        if len(parts) >= 2 and len(parts[1]) == 32:
            return parts[1]
    return None


def _allowed_fallback_hosts(config: ProxyConfig) -> set[str]:
    hosts = {
        httpx.URL(config.openai_base_url).host,
        httpx.URL(config.anthropic_base_url).host,
        httpx.URL(config.gemini_base_url).host,
    }
    hosts.update(h.strip().lower() for h in config.fallback_host_allowlist if h.strip())
    return {h for h in hosts if h}


def _upstream_base(config: ProxyConfig, provider: Provider, override: str | None) -> str:
    if override:
        try:
            host = httpx.URL(override).host.lower()
            scheme = httpx.URL(override).scheme
        except Exception:
            host, scheme = "", ""
        explicitly_allowed = host in {h.strip().lower() for h in config.fallback_host_allowlist}
        # Customer keys only travel over plain http to hosts an operator listed explicitly
        # (e.g. an in-VPC gateway); provider hosts must stay on https.
        if host in _allowed_fallback_hosts(config) and (
            scheme == "https" or (scheme == "http" and explicitly_allowed)
        ):
            return override.rstrip("/")
        # fallback_route.base_url is editable through the control plane. Forwarding the
        # customer's live API key to an arbitrary host would hand it to whoever set it.
        logger.warning(
            "Ignoring fallback base_url host %r (not in MERIDIAN_FALLBACK_HOST_ALLOWLIST).", host
        )
    if provider == Provider.OPENAI:
        return config.openai_base_url.rstrip("/")
    if provider == Provider.ANTHROPIC:
        return config.anthropic_base_url.rstrip("/")
    if provider == Provider.GEMINI:
        return config.gemini_base_url.rstrip("/")
    return config.openai_base_url.rstrip("/")


# SDKs also call GET /models, file retrieval, DELETE etc. through the same base URL.
_PASSTHROUGH_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]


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
    if not db_url and sink is None:
        logger.error(
            "DATABASE_URL is not set: traffic will be forwarded but NOT recorded, and "
            "circuit-breaker policies will not apply."
        )
    _install_access_log_redaction()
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
                # Long reads: non-streaming reasoning / extended-thinking calls can run for
                # minutes (the official SDKs allow 10). Connect stays short so a dead
                # upstream fails fast with a 502 instead of hanging the agent.
                timeout=httpx.Timeout(
                    connect=10.0,
                    read=cfg.upstream_timeout_s,
                    write=60.0,
                    pool=10.0,
                ),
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
        if route.provider != default_provider:
            # The client's credential belongs to default_provider. Sending it to another
            # provider would leak the customer's key to a third party (and fail with 401),
            # and the response could not be translated back into the SDK's format.
            logger.warning(
                "Ignoring cross-provider route %s -> %s (%s); only same-provider model or "
                "base-URL fallback is supported inline.",
                default_provider.value,
                route.provider.value,
                route.reason,
            )
            route = RouteDecision(provider=default_provider, reason="cross_provider_blocked")
        if route.model_override and isinstance(req_json, dict) and req_json:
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
        should_tee = (
            request.method == "POST"
            and bool(_TEE_PATTERNS[default_provider].match(subpath))
        )

        def _parse_exchange(
            raw_resp: bytes, resp_headers: dict[str, str], latency_ms: int
        ) -> RecordedExchange | None:
            try:
                if route.provider == Provider.OPENAI:
                    return parse_openai_exchange(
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
                    return parse_anthropic_exchange(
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
                    return parse_gemini_exchange(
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
            except Exception as exc:
                logger.warning("Failed to parse exchange for tee (fail-open): %s", type(exc).__name__)
                return None

        def _tee_exchange(raw_resp: bytes, resp_headers: dict[str, str]) -> None:
            """Hand the captured bytes to a background task: parsing (up to
            max_capture_bytes of JSON/SSE) runs in a worker thread, never on the
            event loop and never before the response is returned."""
            if not should_tee:
                return
            latency_ms = int((time.perf_counter_ns() - start_ns) / 1_000_000)

            async def _parse_then_record() -> None:
                ex = await asyncio.to_thread(_parse_exchange, raw_resp, resp_headers, latency_ms)
                if ex is not None:
                    await active_sink.record(ex)

            schedule_task(_parse_then_record)

        if is_stream:
            upstream_req = client.build_request(
                method=request.method,
                url=target_url,
                headers=forward_headers,
                content=raw_body,
            )
            try:
                upstream_resp = await client.send(upstream_req, stream=True)
            except httpx.TimeoutException:
                return _upstream_error(504, "upstream_timeout", "Upstream provider timed out.")
            except httpx.TransportError as exc:
                logger.warning("Upstream unreachable: %s", type(exc).__name__)
                return _upstream_error(502, "upstream_unreachable", "Upstream provider unreachable.")
            resp_headers = {k.lower(): v for k, v in upstream_resp.headers.items()}
            out_headers = _filter_response_headers(dict(upstream_resp.headers))
            buffer = bytearray()

            async def _stream_and_tee() -> AsyncIterator[bytes]:
                try:
                    async for chunk in upstream_resp.aiter_bytes():
                        if len(buffer) < cfg.max_capture_bytes:
                            remaining = cfg.max_capture_bytes - len(buffer)
                            buffer.extend(chunk[:remaining])
                        yield chunk
                except httpx.HTTPError as exc:
                    # Headers are already sent. Re-raise so the connection is aborted and
                    # the SDK reports an error, instead of a cleanly ended but truncated
                    # answer. The finally block still records what was received.
                    logger.warning("Upstream stream aborted: %s", type(exc).__name__)
                    raise
                finally:
                    await upstream_resp.aclose()
                    _tee_exchange(bytes(buffer), resp_headers)

            return StreamingResponse(
                _stream_and_tee(),
                status_code=upstream_resp.status_code,
                headers=out_headers,
                media_type=upstream_resp.headers.get("content-type", "text/event-stream"),
            )

        try:
            upstream_resp = await client.request(
                method=request.method,
                url=target_url,
                headers=forward_headers,
                content=raw_body,
            )
        except httpx.TimeoutException:
            return _upstream_error(504, "upstream_timeout", "Upstream provider timed out.")
        except httpx.TransportError as exc:
            logger.warning("Upstream unreachable: %s", type(exc).__name__)
            return _upstream_error(502, "upstream_unreachable", "Upstream provider unreachable.")
        resp_headers = {k.lower(): v for k, v in upstream_resp.headers.items()}
        _tee_exchange(upstream_resp.content[: cfg.max_capture_bytes], resp_headers)
        out_headers = _filter_response_headers(dict(upstream_resp.headers))
        return Response(
            content=upstream_resp.content,
            status_code=upstream_resp.status_code,
            headers=out_headers,
            media_type=upstream_resp.headers.get("content-type", "application/json"),
        )

    @app.api_route("/a/{agent_id}/openai/v1/{subpath:path}", methods=_PASSTHROUGH_METHODS)
    async def openai_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.OPENAI, subpath)

    @app.api_route("/a/{agent_id}/anthropic/v1/{subpath:path}", methods=_PASSTHROUGH_METHODS)
    async def anthropic_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.ANTHROPIC, subpath)

    @app.api_route("/a/{agent_id}/gemini/v1beta/{subpath:path}", methods=_PASSTHROUGH_METHODS)
    async def gemini_proxy(request: Request, agent_id: str, subpath: str) -> Response:
        return await _handle_proxy(request, agent_id, Provider.GEMINI, subpath)

    return app


app = create_app()
