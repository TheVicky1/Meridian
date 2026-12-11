"""Canary runners (C1, C5, C6): SpendGuard, Logprob Canary, Workload Canary, Route Compare, APScheduler."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable, Protocol

from apscheduler.schedulers.background import BackgroundScheduler

from cassette_schema import ActionFingerprintVector, OpenCassetteV1, Provider

from meridian_worker.drift.statistics import detect_drift
from meridian_worker.fingerprint.extractor import extract_fingerprint


class SpendLimitExceeded(RuntimeError):
    """Raised when a canary or replay job would exceed max_daily_canary_spend_usd."""


@dataclass
class SpendGuard:
    """Tracks and enforces per-agent daily BYOK spend cap."""

    max_daily_spend_usd: float
    spent_today_usd: float = 0.0

    def ensure_budget(self, estimated_cost_usd: float = 0.0) -> None:
        if self.spent_today_usd + estimated_cost_usd > self.max_daily_spend_usd:
            raise SpendLimitExceeded(
                f"Canary spend cap reached (${self.spent_today_usd:.4f} / ${self.max_daily_spend_usd:.2f})."
            )

    def record(self, actual_cost_usd: float) -> None:
        self.spent_today_usd += max(0.0, actual_cost_usd)


class CanaryModelCaller(Protocol):
    """Abstract model invocation interface (uses encrypted BYOK key in worker memory)."""

    def run_cassette(
        self, cassette: OpenCassetteV1, *, route: Provider | None = None
    ) -> OpenCassetteV1: ...

    def probe_logprobs(self, provider: Provider, model_id: str) -> dict[str, float]: ...


@dataclass(frozen=True)
class LogprobCanaryResult:
    """Result of an ultra-cheap 1-token logprob tripwire check."""

    tv_distance: float
    tripwire_fired: bool
    cost_usd: float


def run_logprob_canary(
    *,
    provider: Provider,
    model_id: str,
    caller: CanaryModelCaller,
    baseline_probs: dict[str, float],
    spend_guard: SpendGuard,
    tv_threshold: float = 0.05,
) -> LogprobCanaryResult:
    """Run a 1-token logprob probe (<$0.01) and compute Total Variation distance."""
    spend_guard.ensure_budget(0.0005)
    current_probs = caller.probe_logprobs(provider, model_id)
    spend_guard.record(0.0005)

    all_tokens = set(baseline_probs) | set(current_probs)
    tv = 0.5 * sum(
        abs(baseline_probs.get(tok, 0.0) - current_probs.get(tok, 0.0)) for tok in all_tokens
    )
    tv = round(tv, 6)
    return LogprobCanaryResult(
        tv_distance=tv,
        tripwire_fired=tv >= tv_threshold,
        cost_usd=0.0005,
    )


def run_workload_canary(
    *,
    golden_cassettes: list[OpenCassetteV1],
    caller: CanaryModelCaller,
    spend_guard: SpendGuard,
    route: Provider | None = None,
) -> list[ActionFingerprintVector]:
    """Re-run fixed Golden Set cassettes against live model and return extracted fingerprints."""
    vectors: list[ActionFingerprintVector] = []
    for cassette in golden_cassettes:
        spend_guard.ensure_budget(0.01)
        result_cassette = caller.run_cassette(cassette, route=route)
        vec = extract_fingerprint(result_cassette)
        spend_guard.record(vec.cost_usd)
        vectors.append(vec)
    return vectors


def compare_provider_routes(
    *,
    golden_cassettes: list[OpenCassetteV1],
    baseline_vectors: list[ActionFingerprintVector],
    routes: list[Provider],
    caller: CanaryModelCaller,
    spend_guard: SpendGuard,
) -> dict[str, dict[str, Any]]:
    """Compare the same model across API, Bedrock, Vertex, OpenRouter (C6)."""
    report: dict[str, dict[str, Any]] = {}
    for route in routes:
        vecs = run_workload_canary(
            golden_cassettes=golden_cassettes,
            caller=caller,
            spend_guard=spend_guard,
            route=route,
        )
        verdict = detect_drift(baseline=baseline_vectors, current=vecs, n_permutations=200)
        report[route.value] = {
            "drifted": verdict.drifted,
            "severity": verdict.severity,
            "confidence_pct": verdict.confidence_pct,
            "drifted_axes": verdict.drifted_axes,
        }
    return report


def create_canary_scheduler(
    job_fn: Callable[[], Any],
    *,
    interval_minutes: int = 60,
) -> BackgroundScheduler:
    """Create an APScheduler instance for recurring hourly Workload Canaries."""
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(job_fn, "interval", minutes=interval_minutes, id="meridian_hourly_canary")
    return scheduler
