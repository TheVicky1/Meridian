"""Tests for PII scrubbing, session stitching, trace importers, and Golden Set Picker."""

from cassette_schema import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.ingestion import (
    SessionPiiScrubber,
    import_trace,
    select_golden_set,
    stitch_exchanges_to_cassette,
)


def test_pii_scrubber_consistency() -> None:
    scrubber = SessionPiiScrubber()
    t1 = scrubber.scrub_text("Email alice@acme.com with key sk-proj-abcdef1234567890")
    t2 = scrubber.scrub_text("Reply to alice@acme.com and bob@acme.com")
    t3 = scrubber.scrub_text("Timestamp 1765490000000 and card 4111-1111-1111-1111")

    assert "<<EMAIL_1>>" in t1
    assert "<<API_KEY_1>>" in t1
    assert "<<EMAIL_1>>" in t2
    assert "<<EMAIL_2>>" in t2
    assert "alice@acme.com" not in t1 and "sk-proj-" not in t1
    assert "1765490000000" in t3
    assert "<<CARD_1>>" in t3
    assert "4111-1111-1111-1111" not in t3


def test_stitch_exchanges_to_cassette_scrubs_and_orders() -> None:
    snap = StackSnapshot(model_id="claude-sonnet-4-6", provider=Provider.ANTHROPIC)
    cassette = stitch_exchanges_to_cassette(
        session_id="sess_stitch_1",
        agent_id="ag_1",
        stack_snapshot=snap,
        exchanges=[
            {
                "input_messages": [{"role": "user", "content": "Refund alice@acme.com"}],
                "tool_calls": [{"id": "tc_1", "name": "check_order", "arguments": {"email": "alice@acme.com"}}],
                "thinking_tokens": 500,
                "cost_usd": 0.005,
            },
            {
                "input_messages": [
                    {"role": "tool", "tool_call_id": "tc_1", "name": "check_order", "output": {"owner": "alice@acme.com"}}
                ],
                "assistant_content": "Refunded alice@acme.com.",
                "stop_reason": "end_turn",
                "cost_usd": 0.004,
            },
        ],
    )
    assert len(cassette.steps) == 4
    assert cassette.steps[0].content == "Refund <<EMAIL_1>>@acme.com"
    assert cassette.steps[1].tool_calls[0].arguments["email"] == "<<EMAIL_1>>@acme.com"
    assert cassette.steps[3].content == "Refunded <<EMAIL_1>>@acme.com."


def test_importers_langfuse_langsmith_otel() -> None:
    lf = import_trace(
        source="langfuse",
        agent_id="ag_1",
        payload={"id": "lf_1", "model": "gpt-4.1", "input": "hello", "output": "world"},
    )
    ls = import_trace(
        source="langsmith",
        agent_id="ag_1",
        payload={
            "id": "ls_1",
            "extra": {"invocation_params": {"model": "claude-sonnet-4-6", "_type": "anthropic"}},
            "inputs": {"messages": [{"role": "user", "content": "hi"}]},
            "outputs": {"output": "hey"},
        },
    )
    otel = import_trace(
        source="otel",
        agent_id="ag_1",
        payload={
            "session_id": "ot_1",
            "attributes": {"gen_ai.system": "gemini", "gen_ai.request.model": "gemini-2.5-pro"},
            "messages": [{"role": "user", "content": "check"}],
        },
    )
    bt = import_trace(
        source="braintrust",
        agent_id="ag_1",
        payload={"id": "bt_1", "metadata": {"model": "gpt-4.1"}, "input": "q", "output": "a"},
    )
    phx = import_trace(
        source="phoenix",
        agent_id="ag_1",
        payload={"id": "phx_1", "model": "claude-sonnet-4-6", "metadata": {"provider": "anthropic"}, "input": "q", "output": "a"},
    )
    kit = import_trace(
        source="kitaru",
        agent_id="ag_1",
        payload={"session_id": "kit_1", "model": "gpt-4o", "input": "q", "output": "a"},
    )
    assert lf.stack_snapshot.model_id == "gpt-4.1"
    assert ls.stack_snapshot.provider == Provider.ANTHROPIC
    assert otel.stack_snapshot.provider == Provider.GEMINI
    assert bt.session_id == "bt_1"
    assert phx.stack_snapshot.provider == Provider.ANTHROPIC
    assert kit.stack_snapshot.model_id == "gpt-4o"


def test_golden_set_picker_covers_unique_paths_and_errors() -> None:
    snap = StackSnapshot(model_id="gpt-4.1", provider=Provider.OPENAI)
    cassettes: list[OpenCassetteV1] = []
    for i in range(40):
        tool_name = "check_order" if i < 35 else ("issue_refund" if i < 38 else "escalate")
        cassettes.append(
            OpenCassetteV1(
                session_id=f"s_{i}",
                agent_id="ag_1",
                stack_snapshot=snap,
                steps=[
                    Step(step_index=0, role=StepRole.USER, content="help"),
                    Step(
                        step_index=1,
                        role=StepRole.ASSISTANT,
                        tool_calls=[ToolCall(id="tc", name=tool_name, arguments={})],
                        error="timeout" if i == 39 else None,
                    ),
                ],
            )
        )

    golden = select_golden_set(cassettes, target_size=10)
    assert len(golden) == 10
    tools_covered = {tc.name for c in golden for s in c.steps for tc in s.tool_calls}
    assert {"check_order", "issue_refund", "escalate"}.issubset(tools_covered)
