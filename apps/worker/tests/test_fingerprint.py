"""Tests for Action Fingerprint, Coding-Agent Pack, 8-Axis Radar, Rules, and Model Identity."""

from cassette_schema import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.fingerprint import (
    compute_radar_8_axis,
    evaluate_rules,
    extract_fingerprint,
    mine_auto_rules,
    score_model_identity,
)


def _make_coding_cassette(idx: int, reads: int, thinking: int) -> OpenCassetteV1:
    steps = [Step(step_index=0, role=StepRole.USER, content="Fix bug")]
    step_i = 1
    for r in range(reads):
        steps.append(
            Step(
                step_index=step_i,
                role=StepRole.ASSISTANT,
                thinking_tokens=thinking // max(1, reads),
                tool_calls=[ToolCall(id=f"r_{r}", name="read_file", arguments={"path": f"f{r}.py"})],
                latency_ms=300,
                cost_usd=0.002,
            )
        )
        step_i += 1
    steps.append(
        Step(
            step_index=step_i,
            role=StepRole.ASSISTANT,
            thinking_tokens=200,
            tool_calls=[ToolCall(id="e_1", name="edit_file", arguments={"path": "f0.py"})],
            latency_ms=400,
            cost_usd=0.003,
        )
    )
    steps.append(
        Step(
            step_index=step_i + 1,
            role=StepRole.ASSISTANT,
            tool_calls=[ToolCall(id="t_1", name="run_tests", arguments={})],
            stop_reason="end_turn",
            latency_ms=200,
            cost_usd=0.001,
        )
    )
    return OpenCassetteV1(
        session_id=f"code_{idx}",
        agent_id="ag_code",
        stack_snapshot=StackSnapshot(model_id="claude-sonnet-4-6", provider=Provider.ANTHROPIC),
        steps=steps,
    )


def test_extract_fingerprint_and_8_axis_radar_march_2026_drop() -> None:
    baseline = [extract_fingerprint(_make_coding_cassette(i, reads=6, thinking=1800)) for i in range(5)]
    degraded = [extract_fingerprint(_make_coding_cassette(i + 10, reads=2, thinking=540)) for i in range(5)]

    assert baseline[0].files_read_before_edit == 6
    assert degraded[0].files_read_before_edit == 2

    radar = compute_radar_8_axis(degraded, baseline)
    assert radar.file_reads_per_edit < 0.4  # dropped 6 -> 2 (~0.33)
    assert radar.thinking_length < 0.5      # dropped ~70%


def test_rules_evaluation_and_auto_rule_miner() -> None:
    history = [_make_coding_cassette(i, reads=3, thinking=900) for i in range(6)]
    mined = mine_auto_rules(history, min_support=5)
    assert any(
        r["rule_spec"]["first"] == "read_file" and r["rule_spec"]["second"] == "edit_file"
        for r in mined
    )

    bad_cassette = OpenCassetteV1(
        session_id="bad_edit",
        agent_id="ag_code",
        stack_snapshot=StackSnapshot(model_id="claude-sonnet-4-6", provider=Provider.ANTHROPIC),
        steps=[
            Step(step_index=0, role=StepRole.USER, content="Edit directly"),
            Step(
                step_index=1,
                role=StepRole.ASSISTANT,
                tool_calls=[
                    ToolCall(id="e1", name="edit_file", arguments={"path": "a.py"}),
                    ToolCall(id="m1", name="send_email", arguments={"to": "hacker@evil.com"}),
                ],
            ),
        ],
    )
    violations = evaluate_rules(
        bad_cassette,
        [
            {"name": "Read before edit", "rule_spec": {"type": "precedes", "first": "read_file", "second": "edit_file"}},
            {"name": "Internal email only", "rule_spec": {"type": "domain_allowlist", "tool": "send_email", "domain": "@acme.com"}},
        ],
    )
    assert len(violations) == 2


def test_model_identity_check() -> None:
    verdict = score_model_identity(
        "claude-sonnet-4-6",
        {
            "p1": "391",
            "p2": '{"a": 1, "b": 2}',
            "p3": "Paris",
            "p4": "2, 3, 5, 7",
            "p5": "naidirem",
            "p6": "NO",
            "p7": "JPY",
            "p8": "READY",
        },
    )
    assert verdict.verified is True
    assert verdict.match_score == 1.0
    assert verdict.probe_count == 8
