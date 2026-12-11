"""Replay Lab Runner (D1, D2, D5, D6, D7, D8): Step-Locked, Free-Run, Pass^k, Semantic Diff, What-If Grid."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol

from cassette_schema import OpenCassetteV1, Step, StepRole, ToolCall

from meridian_worker.replay.mock_ladder import MockLadder

EQUIVALENT_TOOLS: dict[str, str] = {
    "fetch_order": "get_order",
    "check_order": "get_order",
    "view_file": "read_file",
    "cat_file": "read_file",
    "patch_file": "edit_file",
}


def canonical_tool_name(name: str) -> str:
    """Map near-equivalent tool names for Semantic Trajectory Diff (D6)."""
    return EQUIVALENT_TOOLS.get(name.lower(), name.lower())


class ReplayModelCaller(Protocol):
    """Candidate model invocation interface for replay."""

    def next_step(
        self,
        history: list[Step],
        candidate_config: dict[str, Any],
    ) -> Step: ...


@dataclass(frozen=True)
class TrajectoryDiffItem:
    """Aligned step comparison between baseline and replayed candidate."""

    step_index: int
    expected_tools: list[str]
    actual_tools: list[str]
    semantic_match: bool
    argument_diff: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ReplayOutcome:
    """Result of a single cassette replay."""

    session_id: str
    mode: str
    passed: bool
    first_divergence_step: int | None
    fidelity_score: float
    cost_delta_usd: float
    latency_delta_ms: int
    trajectory_diff: list[TrajectoryDiffItem]


def _steps_match(expected: Step, actual: Step) -> tuple[bool, dict[str, Any]]:
    exp_tools = [canonical_tool_name(tc.name) for tc in expected.tool_calls]
    act_tools = [canonical_tool_name(tc.name) for tc in actual.tool_calls]
    if exp_tools != act_tools:
        return False, {"expected_tools": exp_tools, "actual_tools": act_tools}

    arg_diffs: dict[str, Any] = {}
    for etc, atc in zip(expected.tool_calls, actual.tool_calls):
        if etc.arguments != atc.arguments:
            arg_diffs[etc.name] = {"expected": etc.arguments, "actual": atc.arguments}
    return True, arg_diffs


def run_step_locked_replay(
    *,
    cassette: OpenCassetteV1,
    candidate_config: dict[str, Any],
    caller: ReplayModelCaller,
) -> ReplayOutcome:
    """Step-Locked Replay (D1): feeds exact recorded history up to step t and checks step t."""
    diffs: list[TrajectoryDiffItem] = []
    first_div: int | None = None
    cand_cost = 0.0
    cand_latency = 0

    for idx, step in enumerate(cassette.steps):
        if step.role != StepRole.ASSISTANT:
            continue
        actual = caller.next_step(cassette.steps[:idx], candidate_config)
        cand_cost += actual.cost_usd
        cand_latency += actual.latency_ms
        matched, arg_diff = _steps_match(step, actual)
        if not matched and first_div is None:
            first_div = idx
        diffs.append(
            TrajectoryDiffItem(
                step_index=idx,
                expected_tools=[tc.name for tc in step.tool_calls],
                actual_tools=[tc.name for tc in actual.tool_calls],
                semantic_match=matched,
                argument_diff=arg_diff,
            )
        )

    base_cost = sum(s.cost_usd for s in cassette.steps)
    base_latency = sum(s.latency_ms for s in cassette.steps)
    return ReplayOutcome(
        session_id=cassette.session_id,
        mode="step_locked",
        passed=first_div is None,
        first_divergence_step=first_div,
        fidelity_score=1.0,
        cost_delta_usd=round(cand_cost - base_cost, 6),
        latency_delta_ms=cand_latency - base_latency,
        trajectory_diff=diffs,
    )


def run_free_run_replay(
    *,
    cassette: OpenCassetteV1,
    candidate_config: dict[str, Any],
    caller: ReplayModelCaller,
    max_steps: int = 12,
) -> ReplayOutcome:
    """Free-Run Replay (D2) with 5-Rung Mock Ladder & Write-Safety Guard."""
    ladder = MockLadder(cassette)
    initial_user = next((s for s in cassette.steps if s.role == StepRole.USER), cassette.steps[0])
    history: list[Step] = [initial_user]
    expected_assistant = [s for s in cassette.steps if s.role == StepRole.ASSISTANT]

    fidelities: list[float] = []
    diffs: list[TrajectoryDiffItem] = []
    first_div: int | None = None
    cand_cost = 0.0
    cand_latency = 0
    step_idx = 1

    for turn in range(max_steps):
        actual = caller.next_step(history, candidate_config)
        actual_step = actual.model_copy(update={"step_index": step_idx})
        history.append(actual_step)
        step_idx += 1
        cand_cost += actual_step.cost_usd
        cand_latency += actual_step.latency_ms

        if turn < len(expected_assistant):
            matched, arg_diff = _steps_match(expected_assistant[turn], actual_step)
            if not matched and first_div is None:
                first_div = turn
            diffs.append(
                TrajectoryDiffItem(
                    step_index=turn,
                    expected_tools=[tc.name for tc in expected_assistant[turn].tool_calls],
                    actual_tools=[tc.name for tc in actual_step.tool_calls],
                    semantic_match=matched,
                    argument_diff=arg_diff,
                )
            )
        elif first_div is None and actual_step.tool_calls:
            first_div = turn

        if not actual_step.tool_calls:
            break

        halted = False
        for tc in actual_step.tool_calls:
            res = ladder.resolve(tc)
            fidelities.append(res.fidelity_weight)
            history.append(
                Step(
                    step_index=step_idx,
                    role=StepRole.TOOL,
                    tool_call_id=tc.id,
                    name=tc.name,
                    output=res.output,
                )
            )
            step_idx += 1
            if res.halted:
                halted = True
                break
        if halted:
            first_div = first_div if first_div is not None else turn
            break

    avg_fidelity = round(sum(fidelities) / len(fidelities), 4) if fidelities else 1.0
    base_cost = sum(s.cost_usd for s in cassette.steps)
    base_latency = sum(s.latency_ms for s in cassette.steps)
    passed = first_div is None and len(diffs) == len(expected_assistant)
    return ReplayOutcome(
        session_id=cassette.session_id,
        mode="free_run",
        passed=passed,
        first_divergence_step=first_div,
        fidelity_score=avg_fidelity,
        cost_delta_usd=round(cand_cost - base_cost, 6),
        latency_delta_ms=cand_latency - base_latency,
        trajectory_diff=diffs,
    )


def run_repeat_pass_k(
    *,
    cassettes: list[OpenCassetteV1],
    candidate_config: dict[str, Any],
    caller: ReplayModelCaller,
    k: int = 3,
) -> dict[str, Any]:
    """Repeat each session k times and compute Pass^k reliability (D5)."""
    all_pass_k = 0
    fidelities: list[float] = []
    cost_deltas: list[float] = []
    latency_deltas: list[int] = []

    for c in cassettes:
        outcomes = [
            run_free_run_replay(cassette=c, candidate_config=candidate_config, caller=caller)
            for _ in range(k)
        ]
        if all(o.passed for o in outcomes):
            all_pass_k += 1
        fidelities.extend(o.fidelity_score for o in outcomes)
        cost_deltas.extend(o.cost_delta_usd for o in outcomes)
        latency_deltas.extend(o.latency_delta_ms for o in outcomes)

    n = len(cassettes)
    return {
        "k": k,
        "sessions": n,
        "pass_k_rate": round(all_pass_k / n, 4) if n else 0.0,
        "avg_fidelity_score": round(sum(fidelities) / len(fidelities), 4) if fidelities else 1.0,
        "mean_cost_delta_usd": round(sum(cost_deltas) / len(cost_deltas), 6) if cost_deltas else 0.0,
        "mean_latency_delta_ms": int(sum(latency_deltas) / len(latency_deltas)) if latency_deltas else 0,
    }


def run_what_if_grid(
    *,
    cassettes: list[OpenCassetteV1],
    configs: list[dict[str, Any]],
    caller: ReplayModelCaller,
    k: int = 2,
) -> list[dict[str, Any]]:
    """Sweep Model x Prompt x Effort x Temp combinations (D8) and rank by Pass^k."""
    results: list[dict[str, Any]] = []
    for cfg in configs:
        summary = run_repeat_pass_k(cassettes=cassettes, candidate_config=cfg, caller=caller, k=k)
        results.append({"config": cfg, **summary})
    results.sort(key=lambda r: (-r["pass_k_rate"], r["mean_cost_delta_usd"]))
    return results
