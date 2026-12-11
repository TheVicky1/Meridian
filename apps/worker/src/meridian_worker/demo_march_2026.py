"""Reproducible March 2026 Incident Demo (MRD-V15): thinking_effort high -> medium."""

from __future__ import annotations

from typing import Any

from cassette_schema import OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.drift import EValueSentinel, calibrate_noise_floor, detect_drift
from meridian_worker.fingerprint import extract_fingerprint
from meridian_worker.root_cause import (
    find_first_bad_date,
    generate_evidence_pack,
    run_stack_bisect,
)


def _build_coding_session(idx: int, *, effort: str) -> OpenCassetteV1:
    reads = 6 if effort == "high" else 2
    thinking = 1800 if effort == "high" else 540
    steps = [Step(step_index=0, role=StepRole.USER, content=f"Fix auth bug #{idx}")]
    s_idx = 1
    for r in range(reads):
        steps.append(
            Step(
                step_index=s_idx,
                role=StepRole.ASSISTANT,
                thinking_tokens=thinking // reads,
                tool_calls=[ToolCall(id=f"r_{idx}_{r}", name="read_file", arguments={"path": f"m{r}.py"})],
                latency_ms=300,
                cost_usd=0.002,
            )
        )
        s_idx += 1
        steps.append(
            Step(
                step_index=s_idx,
                role=StepRole.TOOL,
                tool_call_id=f"r_{idx}_{r}",
                name="read_file",
                output="def ok(): pass",
            )
        )
        s_idx += 1

    steps.append(
        Step(
            step_index=s_idx,
            role=StepRole.ASSISTANT,
            thinking_tokens=200 if effort == "high" else 60,
            tool_calls=[ToolCall(id=f"e_{idx}", name="edit_file", arguments={"path": "m0.py"})],
            latency_ms=350,
            cost_usd=0.003,
        )
    )
    steps.append(
        Step(
            step_index=s_idx + 1,
            role=StepRole.TOOL,
            tool_call_id=f"e_{idx}",
            name="edit_file",
            output={"ok": True},
        )
    )
    steps.append(
        Step(
            step_index=s_idx + 2,
            role=StepRole.ASSISTANT,
            content="Fixed and verified.",
            stop_reason="end_turn",
        )
    )
    return OpenCassetteV1(
        session_id=f"demo_mar2026_{effort}_{idx}",
        agent_id="code-fixer-v2",
        stack_snapshot=StackSnapshot(
            model_id="claude-sonnet-4-6",
            provider=Provider.ANTHROPIC,
            reasoning_effort=effort,
            system_prompt_hash="sha256:fixed_prompt",
            tool_schema_hash="sha256:fixed_tools",
        ),
        steps=steps,
    )


class _DemoBisectCaller:
    """Simulates provider behaviour under effort=high vs effort=medium."""

    def next_step(self, history: list[Step], candidate_config: dict[str, Any]) -> Step:
        effort = candidate_config.get("effort", "high")
        reads_done = sum(
            1 for s in history for tc in s.tool_calls if tc.name == "read_file"
        )
        edits_done = sum(
            1 for s in history for tc in s.tool_calls if tc.name == "edit_file"
        )
        target_reads = 6 if effort == "high" else 2
        if reads_done < target_reads:
            return Step(
                step_index=len(history),
                role=StepRole.ASSISTANT,
                tool_calls=[
                    ToolCall(
                        id=f"sim_r_{reads_done}",
                        name="read_file",
                        arguments={"path": f"m{reads_done}.py"},
                    )
                ],
                cost_usd=0.002,
                latency_ms=300,
            )
        if edits_done == 0:
            return Step(
                step_index=len(history),
                role=StepRole.ASSISTANT,
                tool_calls=[ToolCall(id="sim_e", name="edit_file", arguments={"path": "m0.py"})],
                cost_usd=0.003,
                latency_ms=350,
            )
        return Step(step_index=len(history), role=StepRole.ASSISTANT, content="Fixed and verified.")


def run_march_2026_incident_demo() -> dict[str, Any]:
    """Execute the full March 2026 incident loop and return alarm + evidence pack."""
    baseline_sessions = [_build_coding_session(i, effort="high") for i in range(8)]
    degraded_sessions = [_build_coding_session(i + 100, effort="medium") for i in range(8)]

    baseline_vecs = [extract_fingerprint(c) for c in baseline_sessions]
    degraded_vecs = [extract_fingerprint(c) for c in degraded_sessions]

    noise_floor = calibrate_noise_floor([baseline_vecs[:4], baseline_vecs[4:]])
    sentinel = EValueSentinel(threshold=10.0)
    verdict = detect_drift(
        baseline=baseline_vecs,
        current=degraded_vecs,
        noise_floor=noise_floor,
        sentinel=sentinel,
        n_permutations=300,
    )

    first_bad = find_first_bad_date(
        [
            {"timestamp": "2026-03-04T12:00Z", "drifted": False},
            {"timestamp": "2026-03-04T13:00Z", "drifted": False},
            {"timestamp": "2026-03-04T14:00Z", "drifted": True},
        ]
    )
    bisect = run_stack_bisect(
        golden_cassettes=baseline_sessions[:3],
        baseline_config={"effort": "high", "model": "claude-sonnet-4-6", "prompt": "p1", "tools": "t1"},
        current_config={"effort": "medium", "model": "claude-sonnet-4-6", "prompt": "p1", "tools": "t1"},
        caller=_DemoBisectCaller(),
    )
    evidence_pack = generate_evidence_pack(
        agent_id="code-fixer-v2",
        confidence_pct=verdict.confidence_pct,
        p_value=verdict.p_value,
        e_value=verdict.e_value,
        first_bad_date=first_bad,
        bisect=bisect,
        plain_english_summary=(
            "Behaviour drift detected: files read before editing dropped 6.0 -> 2.0; "
            "thinking length down 70%. Cause: provider thinking_effort high -> medium, not your code."
        ),
        sample_cassette_ids=[c.session_id for c in degraded_sessions[:3]],
    )
    return {
        "verdict": verdict,
        "bisect": bisect,
        "evidence_pack": evidence_pack,
    }


if __name__ == "__main__":
    result = run_march_2026_incident_demo()
    print("Drift:", result["verdict"].severity, f"{result['verdict'].confidence_pct}% confidence")
    print("Bisect:", result["bisect"].summary)
    print("Evidence HMAC:", result["evidence_pack"]["hmac_sha256"])
