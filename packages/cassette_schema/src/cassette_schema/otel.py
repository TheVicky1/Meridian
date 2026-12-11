"""OpenTelemetry GenAI semantic convention mapping helpers for OpenCassetteV1."""

from __future__ import annotations

from typing import Any

from cassette_schema.models import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall


def cassette_to_otel_attributes(cassette: OpenCassetteV1) -> dict[str, Any]:
    """Export key OpenCassetteV1 metadata as OpenTelemetry GenAI span attributes."""
    total_input = sum(s.input_tokens for s in cassette.steps)
    total_output = sum(s.output_tokens for s in cassette.steps)
    total_thinking = sum(s.thinking_tokens for s in cassette.steps)
    total_cost = round(sum(s.cost_usd for s in cassette.steps), 6)

    attrs: dict[str, Any] = {
        "gen_ai.system": cassette.stack_snapshot.provider.value,
        "gen_ai.request.model": cassette.stack_snapshot.model_id,
        "gen_ai.usage.input_tokens": total_input,
        "gen_ai.usage.output_tokens": total_output,
        "meridian.cassette.version": cassette.cassette_version,
        "meridian.session_id": cassette.session_id,
        "meridian.agent_id": cassette.agent_id,
        "meridian.usage.thinking_tokens": total_thinking,
        "meridian.usage.cost_usd": total_cost,
        "meridian.step_count": len(cassette.steps),
    }
    if cassette.stack_snapshot.temperature is not None:
        attrs["gen_ai.request.temperature"] = cassette.stack_snapshot.temperature
    if cassette.stack_snapshot.reasoning_effort is not None:
        attrs["meridian.stack.reasoning_effort"] = cassette.stack_snapshot.reasoning_effort
    if cassette.stack_snapshot.system_fingerprint is not None:
        attrs["gen_ai.response.system_fingerprint"] = cassette.stack_snapshot.system_fingerprint
    if cassette.otel_trace_id is not None:
        attrs["trace_id"] = cassette.otel_trace_id
    return attrs


def otel_span_to_cassette(
    *,
    session_id: str,
    agent_id: str,
    attributes: dict[str, Any],
    messages: list[dict[str, Any]],
    trace_id: str | None = None,
) -> OpenCassetteV1:
    """Convert an OpenTelemetry GenAI span payload into an OpenCassetteV1."""
    raw_provider = str(attributes.get("gen_ai.system", "openai")).lower()
    provider = Provider(raw_provider) if raw_provider in Provider._value2member_map_ else Provider.OPENAI

    snapshot = StackSnapshot(
        model_id=str(attributes.get("gen_ai.request.model", "unknown-model")),
        provider=provider,
        temperature=attributes.get("gen_ai.request.temperature"),
        reasoning_effort=attributes.get("meridian.stack.reasoning_effort"),
        system_fingerprint=attributes.get("gen_ai.response.system_fingerprint"),
    )

    steps: list[Step] = []
    for idx, msg in enumerate(messages):
        role = StepRole(str(msg.get("role", "user")).lower())
        raw_tcs = msg.get("tool_calls") or []
        tool_calls = [
            ToolCall(
                id=str(tc.get("id", f"tc_{idx}_{i}")),
                name=str(tc["name"]),
                arguments=tc.get("arguments") or {},
                is_mutating=tc.get("is_mutating"),
            )
            for i, tc in enumerate(raw_tcs)
        ]
        steps.append(
            Step(
                step_index=idx,
                role=role,
                content=msg.get("content"),
                thinking_tokens=int(msg.get("thinking_tokens", 0)),
                input_tokens=int(msg.get("input_tokens", 0)),
                output_tokens=int(msg.get("output_tokens", 0)),
                tool_calls=tool_calls,
                tool_call_id=msg.get("tool_call_id"),
                name=msg.get("name"),
                output=msg.get("output"),
                stop_reason=msg.get("stop_reason"),
                latency_ms=int(msg.get("latency_ms", 0)),
                cost_usd=float(msg.get("cost_usd", 0.0)),
            )
        )

    return OpenCassetteV1(
        session_id=session_id,
        agent_id=agent_id,
        stack_snapshot=snapshot,
        steps=steps,
        otel_trace_id=trace_id or attributes.get("trace_id"),
    )
