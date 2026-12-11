"""Tests for Phase 2 Drift Alarm, Canaries, Watchers, and Drift Network."""

from datetime import date

import numpy as np
import pytest

from cassette_schema import ActionFingerprintVector, OpenCassetteV1, Provider, StackSnapshot, Step, StepRole, ToolCall

from meridian_worker.drift import (
    AnonymizedDriftSignal,
    DriftNetworkAggregator,
    EValueSentinel,
    SpendGuard,
    SpendLimitExceeded,
    calibrate_noise_floor,
    check_breaking_changes,
    compare_provider_routes,
    create_canary_scheduler,
    detect_drift,
    run_logprob_canary,
    run_workload_canary,
    scan_deprecations,
)


def _vec(reads: int, thinking: int, latency: int = 900, cost: float = 0.01) -> ActionFingerprintVector:
    return ActionFingerprintVector(
        step_count=reads + 2,
        tool_call_count=reads + 2,
        unique_tools_used=3,
        files_read_before_edit=reads,
        tests_run_before_done=1,
        checks_before_write_actions=reads,
        thinking_tokens=thinking,
        output_tokens=200,
        latency_ms=latency,
        cost_usd=cost,
    )


def test_noise_floor_prevents_false_alarms_on_normal_variance() -> None:
    rng = np.random.default_rng(7)
    base_runs = [
        [_vec(reads=int(rng.integers(5, 8)), thinking=int(rng.normal(1800, 100))) for _ in range(10)]
        for _ in range(3)
    ]
    noise_floor = calibrate_noise_floor(base_runs)
    current_normal = [_vec(reads=int(rng.integers(5, 8)), thinking=int(rng.normal(1800, 100))) for _ in range(10)]

    verdict = detect_drift(
        baseline=base_runs[0],
        current=current_normal,
        noise_floor=noise_floor,
        n_permutations=200,
    )
    assert verdict.drifted is False
    assert verdict.severity == "none"


def test_march_2026_shift_triggers_critical_drift_and_evalue_reset() -> None:
    baseline = [_vec(reads=6, thinking=1800 + (i * 20)) for i in range(10)]
    shifted = [_vec(reads=2, thinking=540 + (i * 10), latency=500, cost=0.004) for i in range(10)]

    sentinel = EValueSentinel(threshold=10.0)
    verdict = detect_drift(
        baseline=baseline,
        current=shifted,
        sentinel=sentinel,
        n_permutations=300,
    )
    assert verdict.drifted is True
    assert verdict.severity == "critical"
    assert verdict.confidence_pct >= 95.0
    assert "file_reads_per_edit" in verdict.drifted_axes
    assert "thinking_length" in verdict.drifted_axes
    assert sentinel.wealth > 1.0

    # Second consecutive canary run compounds sequential e-value wealth past threshold
    detect_drift(baseline=baseline, current=shifted, sentinel=sentinel, n_permutations=300)
    assert sentinel.wealth >= 10.0

    sentinel.reset_baseline()
    assert sentinel.wealth == 1.0


class _MockCaller:
    def __init__(self, degraded_routes: set[Provider] | None = None) -> None:
        self.degraded_routes = degraded_routes or set()

    def probe_logprobs(self, provider: Provider, model_id: str) -> dict[str, float]:
        return {"Yes": 0.60, "No": 0.40}

    def run_cassette(self, cassette: OpenCassetteV1, *, route: Provider | None = None) -> OpenCassetteV1:
        is_bad = route in self.degraded_routes
        reads = 2 if is_bad else 6
        thinking = 500 if is_bad else 1800
        steps = [Step(step_index=0, role=StepRole.USER, content="Fix bug")]
        for r in range(reads):
            steps.append(
                Step(
                    step_index=r + 1,
                    role=StepRole.ASSISTANT,
                    thinking_tokens=thinking // reads,
                    tool_calls=[ToolCall(id=f"r_{r}", name="read_file", arguments={})],
                    cost_usd=0.002,
                    latency_ms=100,
                )
            )
        steps.append(
            Step(
                step_index=reads + 1,
                role=StepRole.ASSISTANT,
                tool_calls=[ToolCall(id="e_1", name="edit_file", arguments={})],
                cost_usd=0.002,
                latency_ms=100,
            )
        )
        return OpenCassetteV1(
            session_id=cassette.session_id,
            agent_id=cassette.agent_id,
            stack_snapshot=cassette.stack_snapshot,
            steps=steps,
        )


def test_logprob_workload_spend_guard_and_route_compare() -> None:
    caller = _MockCaller(degraded_routes={Provider.BEDROCK})
    guard = SpendGuard(max_daily_spend_usd=0.50)

    lp = run_logprob_canary(
        provider=Provider.OPENAI,
        model_id="gpt-4.1",
        caller=caller,
        baseline_probs={"Yes": 0.92, "No": 0.08},
        spend_guard=guard,
    )
    assert lp.tripwire_fired is True
    assert lp.tv_distance == pytest.approx(0.32, abs=1e-4)

    snap = StackSnapshot(model_id="claude-sonnet-4-6", provider=Provider.ANTHROPIC)
    golden = [
        OpenCassetteV1(
            session_id=f"g_{i}",
            agent_id="ag_1",
            stack_snapshot=snap,
            steps=[Step(step_index=0, role=StepRole.USER, content="Fix")],
        )
        for i in range(6)
    ]

    baseline_vecs = run_workload_canary(golden_cassettes=golden, caller=caller, spend_guard=guard)
    routes_report = compare_provider_routes(
        golden_cassettes=golden,
        baseline_vectors=baseline_vecs,
        routes=[Provider.ANTHROPIC, Provider.BEDROCK],
        caller=caller,
        spend_guard=guard,
    )
    assert routes_report["anthropic"]["drifted"] is False
    assert routes_report["bedrock"]["drifted"] is True

    tight_guard = SpendGuard(max_daily_spend_usd=0.001, spent_today_usd=0.001)
    with pytest.raises(SpendLimitExceeded):
        run_logprob_canary(
            provider=Provider.OPENAI,
            model_id="gpt-4.1",
            caller=caller,
            baseline_probs={"Yes": 0.9},
            spend_guard=tight_guard,
        )


def test_watchers_deprecation_breaking_change_and_drift_network() -> None:
    dep_alerts = scan_deprecations(
        [{"agent_id": "ag_1", "model_id": "gpt-4o"}],
        as_of=date(2027, 1, 5),
    )
    assert len(dep_alerts) == 1
    assert dep_alerts[0].urgency == "critical"
    assert dep_alerts[0].recommended_replacement == "gpt-4.1"

    sched = create_canary_scheduler(lambda: None, interval_minutes=60)
    assert sched.get_job("meridian_hourly_canary") is not None

    bc = check_breaking_changes(
        provider=Provider.ANTHROPIC,
        requested_model="claude-sonnet-4-6",
        response_model="claude-sonnet-4-7",
        status_code=400,
        error_body="temperature is not supported in this API version",
    )
    assert {s.kind for s in bc} == {"param_rejected", "silent_model_redirect"}

    network = DriftNetworkAggregator(min_independent_orgs=3)
    assert network.publish(AnonymizedDriftSignal("org1", "anthropic", "claude-sonnet-4-6", "us-east-1", "2026-12-12T14", {"thinking_length": -0.68})) is None
    assert network.publish(AnonymizedDriftSignal("org2", "anthropic", "claude-sonnet-4-6", "us-east-1", "2026-12-12T14", {"thinking_length": -0.72})) is None
    alert = network.publish(AnonymizedDriftSignal("org3", "anthropic", "claude-sonnet-4-6", "us-east-1", "2026-12-12T14", {"thinking_length": -0.70}))
    assert alert is not None
    assert alert.affected_org_count == 3
    assert alert.mean_deltas["thinking_length"] == pytest.approx(-0.70, abs=1e-4)
