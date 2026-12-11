"""Provider request/response and SSE stream parsers for OpenAI, Anthropic, and Gemini."""

from __future__ import annotations

import json
from typing import Any

from cassette_schema import Provider, StackSnapshot

from meridian_proxy.hashing import extract_attachment_hashes, sha256_canonical
from meridian_proxy.recorder import RecordedExchange


def _extract_system_prompt(provider: Provider, body: dict[str, Any]) -> Any:
    if provider == Provider.OPENAI:
        return [m for m in body.get("messages", []) if m.get("role") in {"system", "developer"}]
    if provider == Provider.ANTHROPIC:
        return body.get("system")
    if provider == Provider.GEMINI:
        return body.get("systemInstruction") or body.get("system_instruction")
    return None


def build_stack_snapshot(
    *,
    provider: Provider,
    model_id: str,
    request_body: dict[str, Any],
    request_headers: dict[str, str],
    response_headers: dict[str, str],
    system_fingerprint: str | None = None,
) -> StackSnapshot:
    """Build StackSnapshot from request/response metadata without any auth headers."""
    reasoning_effort = request_body.get("reasoning_effort")
    if reasoning_effort is None and isinstance(request_body.get("thinking"), dict):
        thinking_cfg = request_body["thinking"]
        reasoning_effort = thinking_cfg.get("effort") or thinking_cfg.get("type")

    return StackSnapshot(
        model_id=model_id,
        provider=provider,
        region=response_headers.get("x-region") or request_headers.get("x-meridian-region"),
        api_version=request_headers.get("anthropic-version")
        or response_headers.get("openai-version"),
        system_fingerprint=system_fingerprint,
        temperature=request_body.get("temperature"),
        reasoning_effort=str(reasoning_effort) if reasoning_effort is not None else None,
        system_prompt_hash=sha256_canonical(_extract_system_prompt(provider, request_body)),
        tool_schema_hash=sha256_canonical(request_body.get("tools")),
        sdk_harness_version=request_headers.get("x-meridian-harness")
        or request_headers.get("user-agent"),
        attachment_hashes=extract_attachment_hashes(request_body),
    )


def _iter_sse_json_events(raw_bytes: bytes) -> list[tuple[str | None, dict[str, Any]]]:
    """Parse SSE text/event-stream bytes into (event_name, json_payload) pairs."""
    text = raw_bytes.decode("utf-8", errors="replace")
    events: list[tuple[str | None, dict[str, Any]]] = []
    current_event: str | None = None

    for line in text.splitlines():
        line = line.strip()
        if not line:
            current_event = None
            continue
        if line.startswith("event:"):
            current_event = line[len("event:") :].strip()
        elif line.startswith("data:"):
            data_str = line[len("data:") :].strip()
            if data_str == "[DONE]":
                continue
            try:
                payload = json.loads(data_str)
                if isinstance(payload, dict):
                    events.append((current_event, payload))
            except json.JSONDecodeError:
                continue
    return events


def parse_openai_exchange(
    *,
    agent_id: str,
    session_id: str | None,
    otel_trace_id: str | None,
    request_body: dict[str, Any],
    request_headers: dict[str, str],
    response_headers: dict[str, str],
    raw_response: bytes,
    is_stream: bool,
    latency_ms: int,
) -> RecordedExchange:
    """Parse OpenAI chat completion response (streaming or JSON) into RecordedExchange."""
    content_parts: list[str] = []
    tool_acc: dict[int, dict[str, Any]] = {}
    sys_fp: str | None = None
    model_id = str(request_body.get("model", "unknown"))
    stop_reason: str | None = None
    input_tokens = output_tokens = thinking_tokens = cache_read_tokens = 0

    if not is_stream:
        data = json.loads(raw_response.decode("utf-8"))
        model_id = str(data.get("model", model_id))
        sys_fp = data.get("system_fingerprint")
        choices = data.get("choices") or []
        if choices:
            msg = choices[0].get("message") or {}
            if isinstance(msg.get("content"), str):
                content_parts.append(msg["content"])
            for tc in msg.get("tool_calls") or []:
                fn = tc.get("function") or {}
                args_raw = fn.get("arguments", "{}")
                try:
                    args = json.loads(args_raw) if isinstance(args_raw, str) else args_raw
                except json.JSONDecodeError:
                    args = {"_raw": args_raw}
                tool_acc[len(tool_acc)] = {
                    "id": tc.get("id", f"tc_{len(tool_acc)}"),
                    "name": fn.get("name", "unknown"),
                    "arguments": args,
                }
            stop_reason = choices[0].get("finish_reason")
        usage = data.get("usage") or {}
        input_tokens = int(usage.get("prompt_tokens", 0))
        output_tokens = int(usage.get("completion_tokens", 0))
        thinking_tokens = int(
            (usage.get("completion_tokens_details") or {}).get("reasoning_tokens", 0)
        )
        cache_read_tokens = int(
            (usage.get("prompt_tokens_details") or {}).get("cached_tokens", 0)
        )
    else:
        for _, chunk in _iter_sse_json_events(raw_response):
            model_id = str(chunk.get("model", model_id))
            if chunk.get("system_fingerprint"):
                sys_fp = chunk["system_fingerprint"]
            choices = chunk.get("choices") or []
            if choices:
                delta = choices[0].get("delta") or {}
                if isinstance(delta.get("content"), str):
                    content_parts.append(delta["content"])
                for tc in delta.get("tool_calls") or []:
                    idx = int(tc.get("index", 0))
                    entry = tool_acc.setdefault(idx, {"id": "", "name": "", "arguments_str": ""})
                    if tc.get("id"):
                        entry["id"] = tc["id"]
                    fn = tc.get("function") or {}
                    if fn.get("name"):
                        entry["name"] = fn["name"]
                    if fn.get("arguments"):
                        entry["arguments_str"] += fn["arguments"]
                if choices[0].get("finish_reason"):
                    stop_reason = choices[0]["finish_reason"]
            usage = chunk.get("usage") or {}
            if usage:
                input_tokens = int(usage.get("prompt_tokens", input_tokens))
                output_tokens = int(usage.get("completion_tokens", output_tokens))
                thinking_tokens = int(
                    (usage.get("completion_tokens_details") or {}).get(
                        "reasoning_tokens", thinking_tokens
                    )
                )
                cache_read_tokens = int(
                    (usage.get("prompt_tokens_details") or {}).get(
                        "cached_tokens", cache_read_tokens
                    )
                )

    tool_calls: list[dict[str, Any]] = []
    for idx in sorted(tool_acc):
        entry = tool_acc[idx]
        if "arguments" in entry:
            tool_calls.append(entry)
        else:
            raw_args = entry.get("arguments_str") or "{}"
            try:
                parsed = json.loads(raw_args)
            except json.JSONDecodeError:
                parsed = {"_raw": raw_args}
            tool_calls.append(
                {"id": entry["id"] or f"tc_{idx}", "name": entry["name"], "arguments": parsed}
            )

    snapshot = build_stack_snapshot(
        provider=Provider.OPENAI,
        model_id=model_id,
        request_body=request_body,
        request_headers=request_headers,
        response_headers=response_headers,
        system_fingerprint=sys_fp,
    )
    return RecordedExchange(
        agent_id=agent_id,
        external_session_id=session_id,
        otel_trace_id=otel_trace_id,
        provider=Provider.OPENAI,
        stack_snapshot=snapshot,
        request_body=request_body,
        assistant_content="".join(content_parts),
        tool_calls=tool_calls,
        thinking_tokens=thinking_tokens,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cache_read_tokens=cache_read_tokens,
        stop_reason=stop_reason,
        latency_ms=latency_ms,
    )


def parse_anthropic_exchange(
    *,
    agent_id: str,
    session_id: str | None,
    otel_trace_id: str | None,
    request_body: dict[str, Any],
    request_headers: dict[str, str],
    response_headers: dict[str, str],
    raw_response: bytes,
    is_stream: bool,
    latency_ms: int,
) -> RecordedExchange:
    """Parse Anthropic Messages response (streaming or JSON) into RecordedExchange."""
    content_parts: list[str] = []
    thinking_parts: list[str] = []
    tool_acc: dict[int, dict[str, Any]] = {}
    model_id = str(request_body.get("model", "unknown"))
    stop_reason: str | None = None
    input_tokens = output_tokens = cache_read_tokens = cache_write_tokens = 0

    if not is_stream:
        data = json.loads(raw_response.decode("utf-8"))
        model_id = str(data.get("model", model_id))
        stop_reason = data.get("stop_reason")
        for block in data.get("content") or []:
            btype = block.get("type")
            if btype == "text" and isinstance(block.get("text"), str):
                content_parts.append(block["text"])
            elif btype == "thinking" and isinstance(block.get("thinking"), str):
                thinking_parts.append(block["thinking"])
            elif btype == "tool_use":
                tool_acc[len(tool_acc)] = {
                    "id": block.get("id", f"toolu_{len(tool_acc)}"),
                    "name": block.get("name", "unknown"),
                    "arguments": block.get("input") or {},
                }
        usage = data.get("usage") or {}
        input_tokens = int(usage.get("input_tokens", 0))
        output_tokens = int(usage.get("output_tokens", 0))
        cache_read_tokens = int(usage.get("cache_read_input_tokens", 0))
        cache_write_tokens = int(usage.get("cache_creation_input_tokens", 0))
    else:
        for ev_name, chunk in _iter_sse_json_events(raw_response):
            ctype = ev_name or chunk.get("type")
            if ctype == "message_start":
                msg = chunk.get("message") or {}
                model_id = str(msg.get("model", model_id))
                usage = msg.get("usage") or {}
                input_tokens = int(usage.get("input_tokens", input_tokens))
                cache_read_tokens = int(usage.get("cache_read_input_tokens", cache_read_tokens))
                cache_write_tokens = int(
                    usage.get("cache_creation_input_tokens", cache_write_tokens)
                )
            elif ctype == "content_block_start":
                idx = int(chunk.get("index", 0))
                cb = chunk.get("content_block") or {}
                if cb.get("type") == "tool_use":
                    tool_acc[idx] = {
                        "id": cb.get("id", f"toolu_{idx}"),
                        "name": cb.get("name", "unknown"),
                        "arguments_str": "",
                    }
            elif ctype == "content_block_delta":
                idx = int(chunk.get("index", 0))
                delta = chunk.get("delta") or {}
                dtype = delta.get("type")
                if dtype == "text_delta" and isinstance(delta.get("text"), str):
                    content_parts.append(delta["text"])
                elif dtype == "thinking_delta" and isinstance(delta.get("thinking"), str):
                    thinking_parts.append(delta["thinking"])
                elif dtype == "input_json_delta" and idx in tool_acc:
                    tool_acc[idx]["arguments_str"] += delta.get("partial_json", "")
            elif ctype == "message_delta":
                delta = chunk.get("delta") or {}
                if delta.get("stop_reason"):
                    stop_reason = delta["stop_reason"]
                usage = chunk.get("usage") or {}
                if "output_tokens" in usage:
                    output_tokens = int(usage["output_tokens"])

    tool_calls: list[dict[str, Any]] = []
    for idx in sorted(tool_acc):
        entry = tool_acc[idx]
        if "arguments" in entry:
            tool_calls.append(entry)
        else:
            raw_args = entry.get("arguments_str") or "{}"
            try:
                parsed = json.loads(raw_args)
            except json.JSONDecodeError:
                parsed = {"_raw": raw_args}
            tool_calls.append({"id": entry["id"], "name": entry["name"], "arguments": parsed})

    # Approximate thinking token count if provider doesn't report separate thinking_tokens
    thinking_text = "".join(thinking_parts)
    thinking_tokens = max(0, len(thinking_text) // 4) if thinking_text else 0

    snapshot = build_stack_snapshot(
        provider=Provider.ANTHROPIC,
        model_id=model_id,
        request_body=request_body,
        request_headers=request_headers,
        response_headers=response_headers,
    )
    return RecordedExchange(
        agent_id=agent_id,
        external_session_id=session_id,
        otel_trace_id=otel_trace_id,
        provider=Provider.ANTHROPIC,
        stack_snapshot=snapshot,
        request_body=request_body,
        assistant_content="".join(content_parts),
        tool_calls=tool_calls,
        thinking_tokens=thinking_tokens,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cache_read_tokens=cache_read_tokens,
        cache_write_tokens=cache_write_tokens,
        stop_reason=stop_reason,
        latency_ms=latency_ms,
    )


def parse_gemini_exchange(
    *,
    agent_id: str,
    model_id: str,
    session_id: str | None,
    otel_trace_id: str | None,
    request_body: dict[str, Any],
    request_headers: dict[str, str],
    response_headers: dict[str, str],
    raw_response: bytes,
    is_stream: bool,
    latency_ms: int,
) -> RecordedExchange:
    """Parse Gemini generateContent / streamGenerateContent response into RecordedExchange."""
    content_parts: list[str] = []
    tool_calls: list[dict[str, Any]] = []
    stop_reason: str | None = None
    input_tokens = output_tokens = thinking_tokens = cache_read_tokens = 0

    if is_stream:
        chunks = [payload for _, payload in _iter_sse_json_events(raw_response)]
    else:
        parsed = json.loads(raw_response.decode("utf-8"))
        chunks = parsed if isinstance(parsed, list) else [parsed]

    for chunk in chunks:
        for cand in chunk.get("candidates") or []:
            parts = (cand.get("content") or {}).get("parts") or []
            for part in parts:
                if isinstance(part.get("text"), str) and not part.get("thought"):
                    content_parts.append(part["text"])
                elif "functionCall" in part:
                    fc = part["functionCall"]
                    tool_calls.append(
                        {
                            "id": f"gem_tc_{len(tool_calls)}",
                            "name": fc.get("name", "unknown"),
                            "arguments": fc.get("args") or {},
                        }
                    )
            if cand.get("finishReason"):
                stop_reason = cand["finishReason"]
        usage = chunk.get("usageMetadata") or {}
        if usage:
            input_tokens = int(usage.get("promptTokenCount", input_tokens))
            output_tokens = int(usage.get("candidatesTokenCount", output_tokens))
            thinking_tokens = int(usage.get("thoughtsTokenCount", thinking_tokens))
            cache_read_tokens = int(usage.get("cachedContentTokenCount", cache_read_tokens))

    snapshot = build_stack_snapshot(
        provider=Provider.GEMINI,
        model_id=model_id,
        request_body=request_body,
        request_headers=request_headers,
        response_headers=response_headers,
    )
    return RecordedExchange(
        agent_id=agent_id,
        external_session_id=session_id,
        otel_trace_id=otel_trace_id,
        provider=Provider.GEMINI,
        stack_snapshot=snapshot,
        request_body=request_body,
        assistant_content="".join(content_parts),
        tool_calls=tool_calls,
        thinking_tokens=thinking_tokens,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cache_read_tokens=cache_read_tokens,
        stop_reason=stop_reason,
        latency_ms=latency_ms,
    )
