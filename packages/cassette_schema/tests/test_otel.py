"""Tests for OpenTelemetry GenAI semantic convention mapping."""

from cassette_schema import (
    OpenCassetteV1,
    Provider,
    StackSnapshot,
    Step,
    StepRole,
    ToolCall,
    cassette_to_otel_attributes,
    otel_span_to_cassette,
)


def test_otel_roundtrip() -> None:
    cassette = OpenCassetteV1(
        session_id="sess_otel_1",
        agent_id="ag_1",
        otel_trace_id="4bf92f3577b34da6a3ce929d0e0e4736",
        stack_snapshot=StackSnapshot(
            model_id="claude-sonnet-4-6",
            provider=Provider.ANTHROPIC,
            temperature=0.2,
            reasoning_effort="high",
        ),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Check status"),
            Step(
                step_index=1,
                role=StepRole.ASSISTANT,
                thinking_tokens=500,
                input_tokens=100,
                output_tokens=50,
                cost_usd=0.002,
                tool_calls=[ToolCall(id="tc_1", name="get_status", arguments={})],
            ),
        ],
    )

    attrs = cassette_to_otel_attributes(cassette)
    assert attrs["gen_ai.system"] == "anthropic"
    assert attrs["gen_ai.request.model"] == "claude-sonnet-4-6"
    assert attrs["meridian.usage.thinking_tokens"] == 500

    reconstructed = otel_span_to_cassette(
        session_id="sess_otel_1",
        agent_id="ag_1",
        attributes=attrs,
        messages=[
            {"role": "user", "content": "Check status"},
            {
                "role": "assistant",
                "thinking_tokens": 500,
                "input_tokens": 100,
                "output_tokens": 50,
                "cost_usd": 0.002,
                "tool_calls": [{"id": "tc_1", "name": "get_status", "arguments": {}}],
            },
        ],
    )
    assert reconstructed.stack_snapshot.provider == Provider.ANTHROPIC
    assert reconstructed.steps[1].tool_calls[0].name == "get_status"
