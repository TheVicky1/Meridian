"""Trace importers (A4) converting Langfuse, LangSmith, Braintrust, Phoenix, Kitaru, and OTel to OpenCassetteV1."""

from __future__ import annotations

import json
from typing import Any, Literal

from cassette_schema import (
    OpenCassetteV1,
    Provider,
    StackSnapshot,
    Step,
    StepRole,
    ToolCall,
    otel_span_to_cassette,
)

from meridian_worker.ingestion.pii import SessionPiiScrubber

ImportSource = Literal["langfuse", "langsmith", "braintrust", "phoenix", "kitaru", "otel"]


def import_trace(
    *,
    source: ImportSource,
    agent_id: str,
    payload: dict[str, Any],
) -> OpenCassetteV1:
    """Import an external observability trace into a PII-scrubbed OpenCassetteV1."""
    scrubber = SessionPiiScrubber()

    if source == "otel":
        cassette = otel_span_to_cassette(
            session_id=str(payload.get("session_id", payload.get("trace_id", "otel_sess"))),
            agent_id=agent_id,
            attributes=payload.get("attributes") or {},
            messages=scrubber.scrub_value(payload.get("messages") or []),
            trace_id=payload.get("trace_id"),
        )
        return cassette

    if source == "langfuse":
        session_id = str(payload.get("id") or payload.get("sessionId") or "lf_sess")
        obs = payload.get("observations") or []
        model_id = str(payload.get("model") or (obs[0].get("model") if obs else "unknown"))
        provider = _safe_provider(payload.get("provider", "openai"))
        steps = _normalize_generic_messages(
            scrubber,
            payload.get("messages")
            or [
                {"role": "user", "content": payload.get("input", "")},
                {"role": "assistant", "content": payload.get("output", "")},
            ],
        )
        return OpenCassetteV1(
            session_id=session_id,
            agent_id=agent_id,
            stack_snapshot=StackSnapshot(model_id=model_id, provider=provider),
            steps=steps,
        )

    if source == "langsmith":
        session_id = str(payload.get("id") or payload.get("run_id") or "ls_sess")
        extra = payload.get("extra") or {}
        inv = extra.get("invocation_params") or {}
        model_id = str(inv.get("model") or inv.get("model_name") or "unknown")
        provider = _safe_provider(inv.get("_type", "openai"))
        raw_msgs = (payload.get("inputs") or {}).get("messages") or [
            {"role": "user", "content": str(payload.get("inputs", {}))}
        ]
        out_msg = (payload.get("outputs") or {}).get("output") or (
            payload.get("outputs") or {}
        ).get("content")
        if out_msg is not None:
            raw_msgs = [*raw_msgs, {"role": "assistant", "content": str(out_msg)}]
        return OpenCassetteV1(
            session_id=session_id,
            agent_id=agent_id,
            stack_snapshot=StackSnapshot(
                model_id=model_id,
                provider=provider,
                temperature=inv.get("temperature"),
            ),
            steps=_normalize_generic_messages(scrubber, raw_msgs),
        )

    # braintrust, phoenix, kitaru share standard span/event shapes
    session_id = str(payload.get("id") or payload.get("session_id") or f"{source}_sess")
    meta = payload.get("metadata") or {}
    model_id = str(meta.get("model") or payload.get("model") or "unknown")
    provider = _safe_provider(meta.get("provider", "openai"))
    raw_msgs = payload.get("messages") or payload.get("events") or [
        {"role": "user", "content": str(payload.get("input", ""))},
        {"role": "assistant", "content": str(payload.get("output", ""))},
    ]
    return OpenCassetteV1(
        session_id=session_id,
        agent_id=agent_id,
        stack_snapshot=StackSnapshot(model_id=model_id, provider=provider),
        steps=_normalize_generic_messages(scrubber, raw_msgs),
    )


def _safe_provider(raw: str) -> Provider:
    val = raw.lower()
    if "anthropic" in val or "claude" in val:
        return Provider.ANTHROPIC
    if "gemini" in val or "google" in val or "vertex" in val:
        return Provider.GEMINI
    if "bedrock" in val:
        return Provider.BEDROCK
    return Provider.OPENAI


def _content_text(content: Any) -> str | None:
    """Flatten multimodal content arrays ([{"type": "text", "text": ...}]) to plain text."""
    if content is None or isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = [
            str(part.get("text", "")) if isinstance(part, dict) else str(part) for part in content
        ]
        return "\n".join(p for p in parts if p)
    return str(content)


def _tool_call(scrubber: SessionPiiScrubber, tc: dict[str, Any], fallback_id: str) -> ToolCall:
    """Accept {name, arguments} and OpenAI's {type: "function", function: {name, arguments}}."""
    fn = tc.get("function") if isinstance(tc.get("function"), dict) else {}
    name = tc.get("name") or fn.get("name") or "unknown"
    args: Any = tc.get("arguments", fn.get("arguments")) or {}
    if isinstance(args, str):
        try:
            args = json.loads(args)
        except ValueError:
            args = {"_raw": args}
    if not isinstance(args, dict):
        args = {"_value": args}
    return ToolCall(
        id=str(tc.get("id") or fallback_id),
        name=str(name),
        arguments=scrubber.scrub_value(args),
        is_mutating=tc.get("is_mutating"),
    )


def _normalize_generic_messages(
    scrubber: SessionPiiScrubber, raw_msgs: list[dict[str, Any]]
) -> list[Step]:
    steps: list[Step] = []
    if not isinstance(raw_msgs, list):
        raise ValueError("trace messages must be a list")
    for idx, msg in enumerate(m for m in raw_msgs if isinstance(m, dict)):
        role_raw = str(msg.get("role", "user")).lower()
        role = StepRole(role_raw) if role_raw in StepRole._value2member_map_ else StepRole.USER
        content = _content_text(msg.get("content"))
        scrubbed_content = scrubber.scrub_text(content) if content is not None else None
        tcs = [
            _tool_call(scrubber, tc, f"tc_{idx}_{i}")
            for i, tc in enumerate(msg.get("tool_calls") or [])
            if isinstance(tc, dict)
        ]
        if role == StepRole.TOOL:
            steps.append(
                Step(
                    step_index=idx,
                    role=StepRole.TOOL,
                    tool_call_id=msg.get("tool_call_id") or f"tc_{idx}",
                    name=msg.get("name") or "tool",
                    output=scrubber.scrub_value(msg.get("output") or scrubbed_content),
                )
            )
        else:
            steps.append(
                Step(
                    step_index=idx,
                    role=role,
                    content=scrubbed_content,
                    tool_calls=tcs,
                    thinking_tokens=int(msg.get("thinking_tokens", 0)),
                    latency_ms=int(msg.get("latency_ms", 0)),
                    cost_usd=float(msg.get("cost_usd", 0.0)),
                )
            )
    return steps
