"""Unit tests for OpenCassetteV1 across OpenAI, Anthropic, and Gemini sessions."""

import pytest
from pydantic import ValidationError

from cassette_schema import (
    ActionFingerprintVector,
    OpenCassetteV1,
    Provider,
    Radar8Axis,
    StackSnapshot,
    Step,
    StepRole,
    ToolCall,
    export_schemas,
)


def test_openai_refund_session_validates_and_infers_mutating_tools() -> None:
    cassette = OpenCassetteV1(
        session_id="sess_openai_01",
        agent_id="ag_refund_prod",
        stack_snapshot=StackSnapshot(
            model_id="gpt-4.1",
            provider=Provider.OPENAI,
            temperature=0.0,
            system_fingerprint="fp_openai_123",
            system_prompt_hash="sha256:aaa",
            tool_schema_hash="sha256:bbb",
        ),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Refund order #1042"),
            Step(
                step_index=1,
                role=StepRole.ASSISTANT,
                tool_calls=[ToolCall(id="tc_1", name="check_order", arguments={"order_id": "1042"})],
                input_tokens=120,
                output_tokens=24,
                latency_ms=420,
                cost_usd=0.0012,
            ),
            Step(
                step_index=2,
                role=StepRole.TOOL,
                tool_call_id="tc_1",
                name="check_order",
                output={"status": "delivered", "amount": 49.0},
            ),
            Step(
                step_index=3,
                role=StepRole.ASSISTANT,
                tool_calls=[
                    ToolCall(id="tc_2", name="issue_refund", arguments={"order_id": "1042"})
                ],
                stop_reason="tool_calls",
                latency_ms=390,
                cost_usd=0.0011,
            ),
        ],
    )

    assert cassette.steps[1].tool_calls[0].is_mutating is False
    assert cassette.steps[3].tool_calls[0].is_mutating is True


def test_anthropic_coding_session_with_thinking_and_cache() -> None:
    cassette = OpenCassetteV1(
        session_id="sess_anth_01",
        agent_id="ag_code_fixer",
        stack_snapshot=StackSnapshot(
            model_id="claude-sonnet-4-6",
            provider=Provider.ANTHROPIC,
            reasoning_effort="high",
            api_version="2026-01-01",
        ),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Fix auth bug in login.py"),
            Step(
                step_index=1,
                role=StepRole.ASSISTANT,
                thinking_tokens=1850,
                cache_read_tokens=4096,
                tool_calls=[ToolCall(id="toolu_1", name="read_file", arguments={"path": "login.py"})],
                stop_reason="tool_use",
            ),
            Step(
                step_index=2,
                role=StepRole.TOOL,
                tool_call_id="toolu_1",
                name="read_file",
                output="def login(): ...",
            ),
            Step(
                step_index=3,
                role=StepRole.ASSISTANT,
                thinking_tokens=920,
                tool_calls=[ToolCall(id="toolu_2", name="edit_file", arguments={"path": "login.py"})],
                stop_reason="end_turn",
            ),
        ],
    )

    assert cassette.stack_snapshot.reasoning_effort == "high"
    assert cassette.steps[1].tool_calls[0].is_mutating is False
    assert cassette.steps[3].tool_calls[0].is_mutating is True


def test_gemini_session_validates() -> None:
    cassette = OpenCassetteV1(
        session_id="sess_gem_01",
        agent_id="ag_triage",
        stack_snapshot=StackSnapshot(
            model_id="gemini-2.5-pro",
            provider=Provider.GEMINI,
            region="us-central1",
            attachment_hashes=["sha256:deadbeef"],
        ),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Summarize attached invoice"),
            Step(step_index=1, role=StepRole.ASSISTANT, content="Invoice total is $120.00.", stop_reason="STOP"),
        ],
    )
    assert cassette.stack_snapshot.provider == Provider.GEMINI
    assert cassette.stack_snapshot.attachment_hashes == ["sha256:deadbeef"]


def test_invalid_step_ordering_and_empty_tool_step_rejected() -> None:
    snapshot = StackSnapshot(model_id="gpt-4.1", provider=Provider.OPENAI)

    with pytest.raises(ValidationError):
        OpenCassetteV1(
            session_id="sess_bad",
            agent_id="ag_1",
            stack_snapshot=snapshot,
            steps=[
                Step(step_index=2, role=StepRole.USER, content="hi"),
                Step(step_index=1, role=StepRole.ASSISTANT, content="hello"),
            ],
        )

    with pytest.raises(ValidationError):
        Step(step_index=0, role=StepRole.TOOL, output={"ok": True})


def test_action_fingerprint_and_schema_export(tmp_path) -> None:
    vec = ActionFingerprintVector(
        step_count=6,
        tool_call_count=4,
        unique_tools_used=2,
        tool_sequence=["read_file", "read_file", "edit_file", "run_tests"],
        files_read_before_edit=2,
        tests_run_before_done=1,
        radar=Radar8Axis(
            file_reads_per_edit=1.0,
            thinking_length=1.0,
            tests_run_before_done=1.0,
            checks_before_write_actions=1.0,
            steps_per_task=1.0,
            cost_per_task=1.0,
            refusal_rate=1.0,
            latency=1.0,
        ),
    )
    assert vec.radar is not None

    schemas = export_schemas(tmp_path)
    for name in [
        "open_cassette_v1",
        "stack_snapshot",
        "step",
        "tool_call",
        "action_fingerprint_vector",
    ]:
        assert name in schemas
        assert (tmp_path / f"{name}.schema.json").exists()
