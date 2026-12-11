"""Watchers (C8, C9, C10): Deprecation Radar, Breaking-Change Watcher, and Cross-Customer Drift Network."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

from cassette_schema import Provider

DEPRECATION_REGISTRY: dict[str, tuple[date, str]] = {
    "gpt-4o": (date(2027, 1, 14), "gpt-4.1"),
    "gpt-4.1": (date(2027, 1, 14), "gpt-5"),
    "claude-opus-4-5-20251101": (date(2027, 1, 22), "claude-opus-4-6"),
    "gemini-1.5-pro": (date(2026, 9, 24), "gemini-2.5-pro"),
}


@dataclass(frozen=True)
class DeprecationAlert:
    """Alert for an agent pinned to a model approaching retirement."""

    agent_id: str
    model_id: str
    retirement_date: date
    days_remaining: int
    urgency: Literal["info", "warning", "critical"]
    recommended_replacement: str


def scan_deprecations(
    agents: list[dict[str, str]],
    *,
    as_of: date | None = None,
) -> list[DeprecationAlert]:
    """Check monitored agents against known provider model retirement dates."""
    today = as_of or date.today()
    alerts: list[DeprecationAlert] = []
    for ag in agents:
        model_id = ag["model_id"]
        if model_id in DEPRECATION_REGISTRY:
            ret_date, replacement = DEPRECATION_REGISTRY[model_id]
            days_left = (ret_date - today).days
            if days_left <= 14:
                urgency: Literal["info", "warning", "critical"] = "critical"
            elif days_left <= 45:
                urgency = "warning"
            else:
                urgency = "info"
            alerts.append(
                DeprecationAlert(
                    agent_id=ag["agent_id"],
                    model_id=model_id,
                    retirement_date=ret_date,
                    days_remaining=days_left,
                    urgency=urgency,
                    recommended_replacement=replacement,
                )
            )
    return alerts


@dataclass(frozen=True)
class BreakingChangeSignal:
    """Detected API parameter rejection or silent dated-model redirect."""

    provider: Provider
    kind: Literal["param_rejected", "silent_model_redirect"]
    detail: str


def check_breaking_changes(
    *,
    provider: Provider,
    requested_model: str,
    response_model: str | None,
    status_code: int,
    error_body: str = "",
) -> list[BreakingChangeSignal]:
    """Detect API breaking changes such as rejected temperature or silent model redirects."""
    signals: list[BreakingChangeSignal] = []
    if status_code == 400 and "temperature" in error_body.lower():
        signals.append(
            BreakingChangeSignal(
                provider=provider,
                kind="param_rejected",
                detail=f"{provider.value} rejected 'temperature' parameter: {error_body[:120]}",
            )
        )
    if response_model and response_model != requested_model and not response_model.startswith(requested_model):
        signals.append(
            BreakingChangeSignal(
                provider=provider,
                kind="silent_model_redirect",
                detail=f"Requested '{requested_model}' but provider served '{response_model}'.",
            )
        )
    return signals


@dataclass(frozen=True)
class AnonymizedDriftSignal:
    """Zero-PII, numeric-only shift signal published to the global Drift Network."""

    org_hash: str
    provider: str
    model_id: str
    region: str
    timestamp_bucket: str
    metric_deltas: dict[str, float]


@dataclass(frozen=True)
class SystemicDriftAlert:
    """Global Drift Network alert when multiple independent orgs shift together."""

    provider: str
    model_id: str
    timestamp_bucket: str
    affected_org_count: int
    mean_deltas: dict[str, float]


class DriftNetworkAggregator:
    """Aggregates anonymized numeric drift signals across customers (Downdetector for AI Behaviour)."""

    def __init__(self, *, min_independent_orgs: int = 3) -> None:
        self.min_independent_orgs = min_independent_orgs
        self._buckets: dict[tuple[str, str, str], dict[str, dict[str, float]]] = defaultdict(dict)

    def publish(self, signal: AnonymizedDriftSignal) -> SystemicDriftAlert | None:
        """Record an anonymized org signal and emit a SystemicDriftAlert if threshold reached."""
        key = (signal.provider, signal.model_id, signal.timestamp_bucket)
        self._buckets[key][signal.org_hash] = signal.metric_deltas

        orgs = self._buckets[key]
        if len(orgs) < self.min_independent_orgs:
            return None

        metric_sums: dict[str, float] = defaultdict(float)
        metric_counts: dict[str, int] = defaultdict(int)
        for deltas in orgs.values():
            for metric, val in deltas.items():
                metric_sums[metric] += val
                metric_counts[metric] += 1

        mean_deltas = {
            m: round(metric_sums[m] / metric_counts[m], 4) for m in sorted(metric_sums)
        }
        return SystemicDriftAlert(
            provider=signal.provider,
            model_id=signal.model_id,
            timestamp_bucket=signal.timestamp_bucket,
            affected_org_count=len(orgs),
            mean_deltas=mean_deltas,
        )
