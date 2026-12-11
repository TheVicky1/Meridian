"""Multi-turn & sub-agent session stitcher producing scrubbed OpenCassetteV1."""

from __future__ import annotations

from typing import Any

from cassette_schema import OpenCassetteV1, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.ingestion.pii import SessionPiiScrubber


def stitch_exchanges_to_cassette(
    *,
    session_id: str,
    agent_id: str,
    stack_snapshot: StackSnapshot,
    exchanges: list[dict[str, Any]],
    otel_trace_id: str | None = None,
) -> OpenCassetteV1:
    """Stitch ordered proxy/trace exchanges into a single PII-scrubbed OpenCassetteV1."""
    scrubber = SessionPiiScrubber()
    steps: list[Step] = []
    idx = 0

    for ex in exchanges:
        for msg in ex.get("input_messages") or []:
            role_raw = str(msg.get("role", "user")).lower()
            role = StepRole(role_raw) if role_raw in StepRole._value2member_map_ else StepRole.USER
            content = msg.get("content")
            if isinstance(content, str):
                content = scrubber.scrub_text(content)
            elif content is not None:
                content = str(scrubber.scrub_value(content))

            if role == StepRole.TOOL:
                steps.append(
                    Step(
                        step_index=idx,
                        role=StepRole.TOOL,
                        tool_call_id=msg.get("tool_call_id"),
                        name=msg.get("name"),
                        output=scrubber.scrub_value(msg.get("output") or content),
                    )
                )
            else:
                steps.append(Step(step_index=idx, role=role, content=content))
            idx += 1

        raw_tcs = ex.get("tool_calls") or []
        tool_calls = [
            ToolCall(
                id=str(tc.get("id", f"tc_{idx}_{i}")),
                name=str(tc["name"]),
                arguments=scrubber.scrub_value(tc.get("arguments") or {}),
                is_mutating=tc.get("is_mutating"),
            )
            for i, tc in enumerate(raw_tcs)
        ]
        assistant_text = ex.get("assistant_content")
        steps.append(
            Step(
                step_index=idx,
                role=StepRole.ASSISTANT,
                content=scrubber.scrub_text(assistant_text) if assistant_text else None,
                thinking_tokens=int(ex.get("thinking_tokens", 0)),
                input_tokens=int(ex.get("input_tokens", 0)),
                output_tokens=int(ex.get("output_tokens", 0)),
                cache_read_tokens=int(ex.get("cache_read_tokens", 0)),
                cache_write_tokens=int(ex.get("cache_write_tokens", 0)),
                tool_calls=tool_calls,
                stop_reason=ex.get("stop_reason"),
                error=ex.get("error"),
                latency_ms=int(ex.get("latency_ms", 0)),
                cost_usd=float(ex.get("cost_usd", 0.0)),
            )
        )
        idx += 1

    return OpenCassetteV1(
        session_id=session_id,
        agent_id=agent_id,
        stack_snapshot=stack_snapshot,
        steps=steps,
        otel_trace_id=otel_trace_id,
    )
