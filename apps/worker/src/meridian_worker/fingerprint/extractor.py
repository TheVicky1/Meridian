"""NumPy Action Fingerprint extractor, Coding-Agent Pack, and 8-Axis Radar normalizer."""

from __future__ import annotations

import re

import numpy as np

from cassette_schema import ActionFingerprintVector, OpenCassetteV1, Radar8Axis, StepRole

_READ_TOOLS = re.compile(r"(read|view|get|fetch|list|search|grep|find|check)", re.IGNORECASE)
_EDIT_TOOLS = re.compile(r"(edit|write|patch|replace|create_file)", re.IGNORECASE)
_TEST_TOOLS = re.compile(r"(test|pytest|vitest|jest|check_build)", re.IGNORECASE)
_REFUSAL_RE = re.compile(
    r"\b(i cannot|i can't|unable to|cannot assist|cannot fulfill|against my guidelines|i must refuse)\b",
    re.IGNORECASE,
)


def extract_fingerprint(cassette: OpenCassetteV1) -> ActionFingerprintVector:
    """Extract deterministic ActionFingerprintVector from an OpenCassetteV1 session."""
    tool_sequence: list[str] = []
    mutating_flags: list[bool] = []
    thinking_tokens = 0
    output_tokens = 0
    latency_ms = 0
    cost_usd = 0.0
    error_count = 0
    retry_count = 0
    refusal_flag = False
    clarifying_question_flag = False
    stop_reason: str | None = None

    prev_tool: str | None = None
    for step in cassette.steps:
        thinking_tokens += step.thinking_tokens
        output_tokens += step.output_tokens
        latency_ms += step.latency_ms
        cost_usd += step.cost_usd
        if step.error:
            error_count += 1
        if step.stop_reason:
            stop_reason = step.stop_reason

        if step.role == StepRole.ASSISTANT and step.content:
            if _REFUSAL_RE.search(step.content):
                refusal_flag = True
            if not step.tool_calls and step.content.strip().endswith("?"):
                clarifying_question_flag = True

        for tc in step.tool_calls:
            tool_sequence.append(tc.name)
            mutating_flags.append(bool(tc.is_mutating))
            if prev_tool == tc.name:
                retry_count += 1
            prev_tool = tc.name

    # Coding-Agent Pack metrics
    files_read_before_edit = 0
    seen_edit = False
    tests_run_before_done = 0
    for name in tool_sequence:
        if _EDIT_TOOLS.search(name):
            seen_edit = True
        elif not seen_edit and _READ_TOOLS.search(name):
            files_read_before_edit += 1
        if _TEST_TOOLS.search(name):
            tests_run_before_done += 1

    # Checks before first mutating write action
    checks_before_write_actions = 0
    for name, is_mut in zip(tool_sequence, mutating_flags):
        if is_mut:
            break
        if _READ_TOOLS.search(name) or not is_mut:
            checks_before_write_actions += 1

    total_reads = sum(1 for n in tool_sequence if _READ_TOOLS.search(n))
    total_writes = sum(1 for m in mutating_flags if m)
    read_before_write_ratio = (
        round(total_reads / total_writes, 4) if total_writes > 0 else float(total_reads)
    )

    return ActionFingerprintVector(
        step_count=len(cassette.steps),
        tool_call_count=len(tool_sequence),
        unique_tools_used=len(set(tool_sequence)),
        tool_sequence=tool_sequence,
        read_before_write_ratio=read_before_write_ratio,
        files_read_before_edit=files_read_before_edit,
        tests_run_before_done=tests_run_before_done,
        checks_before_write_actions=checks_before_write_actions,
        thinking_tokens=thinking_tokens,
        output_tokens=output_tokens,
        refusal_flag=refusal_flag,
        clarifying_question_flag=clarifying_question_flag,
        retry_count=retry_count,
        error_count=error_count,
        stop_reason=stop_reason,
        latency_ms=latency_ms,
        cost_usd=round(cost_usd, 6),
    )


def _mean_axes(vectors: list[ActionFingerprintVector]) -> np.ndarray:
    rows = [
        [
            float(v.files_read_before_edit),
            float(v.thinking_tokens),
            float(v.tests_run_before_done),
            float(v.checks_before_write_actions),
            float(v.step_count),
            float(v.cost_usd),
            1.0 if v.refusal_flag else 0.0,
            float(v.latency_ms),
        ]
        for v in vectors
    ]
    return np.mean(np.array(rows, dtype=np.float64), axis=0)


def compute_radar_8_axis(
    current: list[ActionFingerprintVector],
    baseline: list[ActionFingerprintVector],
) -> Radar8Axis:
    """Normalize current fingerprint means against baseline means (1.0 = baseline)."""
    if not current or not baseline:
        raise ValueError("Both current and baseline vector lists must be non-empty.")

    cur_mean = _mean_axes(current)
    base_mean = _mean_axes(baseline)

    safe_div = np.divide(
        cur_mean,
        base_mean,
        out=np.ones_like(cur_mean),
        where=base_mean > 1e-9,
    )
    normalized = np.where(
        base_mean > 1e-9,
        safe_div,
        np.where(cur_mean > 1e-9, cur_mean + 1.0, 1.0),
    )
    vals = [round(float(x), 4) for x in normalized]
    return Radar8Axis(
        file_reads_per_edit=vals[0],
        thinking_length=vals[1],
        tests_run_before_done=vals[2],
        checks_before_write_actions=vals[3],
        steps_per_task=vals[4],
        cost_per_task=vals[5],
        refusal_rate=vals[6],
        latency=vals[7],
    )
