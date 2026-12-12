"""Root Cause & Evidence Engine (F1-F6): First-Bad-Date, Stack Bisect, Counterfactual Blame, Evidence Pack."""

from __future__ import annotations

import hashlib
import hmac
import json
import os
from dataclasses import dataclass
from typing import Any

from cassette_schema import OpenCassetteV1, Step, StepRole

from meridian_worker.replay.runner import ReplayModelCaller, run_free_run_replay


def find_first_bad_date(canary_history: list[dict[str, Any]]) -> str | None:
    """Binary-search chronologically ordered canary runs to find first drifted timestamp (F4)."""
    if not canary_history:
        return None
    lo, hi = 0, len(canary_history) - 1
    first_bad: str | None = None
    while lo <= hi:
        mid = (lo + hi) // 2
        if canary_history[mid].get("drifted"):
            first_bad = str(canary_history[mid]["timestamp"])
            hi = mid - 1
        else:
            lo = mid + 1
    return first_bad


@dataclass(frozen=True)
class StackBisectResult:
    """Percentage attribution across stack variables (effort, model, prompt, tools)."""

    attribution: dict[str, float]
    primary_cause: str
    summary: str


def run_stack_bisect(
    *,
    golden_cassettes: list[OpenCassetteV1],
    baseline_config: dict[str, Any],
    current_config: dict[str, Any],
    caller: ReplayModelCaller,
) -> StackBisectResult:
    """Flip one stack variable at a time from baseline -> current to isolate drift cause (F2)."""
    variables = ["effort", "model", "prompt", "tools"]
    raw_impacts: dict[str, float] = {}

    for var in variables:
        test_cfg = dict(baseline_config)
        if var in current_config:
            test_cfg[var] = current_config[var]
        failures = 0
        for c in golden_cassettes:
            outcome = run_free_run_replay(cassette=c, candidate_config=test_cfg, caller=caller)
            if not outcome.passed:
                failures += 1
        raw_impacts[var] = failures / max(1, len(golden_cassettes))

    total_impact = sum(raw_impacts.values())
    if total_impact <= 1e-9:
        attribution = {v: 0.25 for v in variables}
    else:
        attribution = {v: round(raw_impacts[v] / total_impact, 4) for v in variables}

    primary = max(attribution, key=lambda k: attribution[k])
    pct = int(round(attribution[primary] * 100))
    summary = f"Primary cause: {primary} ({pct}% attribution across Stack Bisect)."
    return StackBisectResult(attribution=attribution, primary_cause=primary, summary=summary)


def compute_counterfactual_blame(
    *,
    cassette: OpenCassetteV1,
    baseline_config: dict[str, Any],
    candidate_config: dict[str, Any],
    caller: ReplayModelCaller,
) -> list[dict[str, Any]]:
    """Swap individual steps with candidate outputs and assign per-step blame scores (F3)."""
    blame_scores: list[dict[str, Any]] = []
    for idx, step in enumerate(cassette.steps):
        if step.role != StepRole.ASSISTANT:
            continue
        base_out = caller.next_step(cassette.steps[:idx], baseline_config)
        cand_out = caller.next_step(cassette.steps[:idx], candidate_config)
        base_tools = [tc.name for tc in base_out.tool_calls]
        cand_tools = [tc.name for tc in cand_out.tool_calls]
        score = 1.0 if base_tools != cand_tools else (0.3 if base_out.content != cand_out.content else 0.0)
        blame_scores.append(
            {
                "step_index": idx,
                "baseline_tools": base_tools,
                "candidate_tools": cand_tools,
                "blame_score": score,
            }
        )
    return blame_scores


def generate_evidence_pack(
    *,
    agent_id: str,
    confidence_pct: float,
    p_value: float,
    e_value: float,
    first_bad_date: str | None,
    bisect: StackBisectResult,
    plain_english_summary: str,
    sample_cassette_ids: list[str],
    signing_secret: str | None = None,
) -> dict[str, Any]:
    """Build a portable, HMAC-signed Evidence Pack (F5, F6) for providers or auditors."""
    secret = signing_secret or os.environ.get("MERIDIAN_EVIDENCE_SIGNING_KEY")
    if not secret:
        if os.environ.get("MERIDIAN_ENV", "development").strip().lower() in {"production", "prod"}:
            raise RuntimeError("MERIDIAN_EVIDENCE_SIGNING_KEY must be set in production.")
        secret = "meridian-dev-signing-key"
    payload = {
        "evidence_version": "1.0",
        "agent_id": agent_id,
        "first_bad_date": first_bad_date,
        "statistics": {
            "confidence_pct": confidence_pct,
            "p_value": p_value,
            "e_value": e_value,
        },
        "bisect_attribution": bisect.attribution,
        "primary_cause": bisect.primary_cause,
        "plain_english_report": plain_english_summary,
        "sample_cassette_ids": sample_cassette_ids,
    }
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    signature = hmac.new(
        secret.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256
    ).hexdigest()
    return {**payload, "hmac_sha256": signature}
