"""Statistical drift engine (C2, C3, C4): Noise Floor, Energy-Distance Permutation, E-values, BH-FDR."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

import numpy as np
from scipy.spatial.distance import cdist
from scipy.stats import mannwhitneyu

from cassette_schema import ActionFingerprintVector, Radar8Axis

from meridian_worker.fingerprint.extractor import compute_radar_8_axis

AXES = [
    "file_reads_per_edit",
    "thinking_length",
    "tests_run_before_done",
    "checks_before_write_actions",
    "steps_per_task",
    "cost_per_task",
    "refusal_rate",
    "latency",
]


def vectors_to_matrix(vectors: list[ActionFingerprintVector]) -> np.ndarray:
    """Convert ActionFingerprintVector list into an (N, 8) float64 feature matrix."""
    if not vectors:
        return np.empty((0, len(AXES)), dtype=np.float64)
    return np.array(
        [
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
        ],
        dtype=np.float64,
    )


def _standardize_pair(x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """Standardize x and y using x's feature-wise std (with safe floor for zero-variance features)."""
    mean = np.mean(x, axis=0)
    std = np.std(x, axis=0)
    scale = np.where(std > 1e-6, std, np.where(np.abs(mean) > 1e-6, np.abs(mean) * 0.1, 1.0))
    return (x - mean) / scale, (y - mean) / scale


def energy_distance(x: np.ndarray, y: np.ndarray) -> float:
    """Compute multivariate two-sample Energy Distance between standardized samples x and y."""
    xs, ys = _standardize_pair(x, y)
    d_xy = float(np.mean(cdist(xs, ys, metric="euclidean")))
    d_xx = float(np.mean(cdist(xs, xs, metric="euclidean")))
    d_yy = float(np.mean(cdist(ys, ys, metric="euclidean")))
    return max(0.0, 2.0 * d_xy - d_xx - d_yy)


@dataclass(frozen=True)
class NoiseFloor:
    """Empirical null variance of a baseline model against itself."""

    mean_distance: float
    std_distance: float
    p95_distance: float


def calibrate_noise_floor(
    baseline_runs: list[list[ActionFingerprintVector]],
    *,
    seed: int = 42,
) -> NoiseFloor:
    """Measure pairwise Energy Distance across repeated baseline runs."""
    if len(baseline_runs) < 2:
        return NoiseFloor(mean_distance=0.0, std_distance=0.0, p95_distance=0.0)

    distances: list[float] = []
    mats = [vectors_to_matrix(run) for run in baseline_runs if run]
    if len(mats) < 2:
        return NoiseFloor(mean_distance=0.0, std_distance=0.0, p95_distance=0.0)
    for i in range(len(mats)):
        for j in range(i + 1, len(mats)):
            distances.append(energy_distance(mats[i], mats[j]))

    arr = np.array(distances, dtype=np.float64)
    return NoiseFloor(
        mean_distance=round(float(np.mean(arr)), 6),
        std_distance=round(float(np.std(arr)), 6),
        p95_distance=round(float(np.percentile(arr, 95)), 6),
    )


def twin_sample_permutation_test(
    baseline: list[ActionFingerprintVector],
    current: list[ActionFingerprintVector],
    *,
    n_permutations: int = 500,
    seed: int = 42,
) -> tuple[float, float, float]:
    """Run fast precomputed-distance permutation test on Energy Distance."""
    x = vectors_to_matrix(baseline)
    y = vectors_to_matrix(current)
    observed = energy_distance(x, y)

    combined = np.vstack([x, y])
    mean = np.mean(combined, axis=0)
    std = np.std(combined, axis=0)
    scale = np.where(std > 1e-6, std, np.where(np.abs(mean) > 1e-6, np.abs(mean) * 0.1, 1.0))
    z = (combined - mean) / scale
    dist_mat = cdist(z, z, metric="euclidean")

    n_total = len(combined)
    n_x = len(x)
    rng = np.random.default_rng(seed)
    obs_perm = max(0.0, 2.0 * float(np.mean(dist_mat[:n_x, n_x:])) - float(np.mean(dist_mat[:n_x, :n_x])) - float(np.mean(dist_mat[n_x:, n_x:])))

    exceedances = 0
    for _ in range(n_permutations):
        perm = rng.permutation(n_total)
        ix = perm[:n_x]
        iy = perm[n_x:]
        d_xy = float(np.mean(dist_mat[np.ix_(ix, iy)]))
        d_xx = float(np.mean(dist_mat[np.ix_(ix, ix)]))
        d_yy = float(np.mean(dist_mat[np.ix_(iy, iy)]))
        stat = max(0.0, 2.0 * d_xy - d_xx - d_yy)
        if stat >= obs_perm:
            exceedances += 1

    p_value = (exceedances + 1.0) / (n_permutations + 1.0)
    confidence_pct = round((1.0 - p_value) * 100.0, 2)
    return round(observed, 6), round(p_value, 6), confidence_pct


@dataclass
class EValueSentinel:
    """Sequential e-value process preventing false-positive inflation on hourly checks."""

    threshold: float = 20.0
    wealth: float = 1.0
    history: list[float] = field(default_factory=list)

    def update(self, p_value: float) -> tuple[float, bool]:
        """Update sequential wealth with calibrated e-value; returns (wealth, triggered)."""
        p_clamped = max(1e-6, min(1.0, p_value))
        # Vovk-Wang calibrator: e = 0.5 * p^(-0.5) (valid e-variable under uniform null)
        e_val = 0.5 * (p_clamped ** -0.5)
        self.wealth = min(1e6, self.wealth * e_val)
        self.history.append(round(e_val, 4))
        return round(self.wealth, 4), self.wealth >= self.threshold

    def reset_baseline(self) -> None:
        """Reset sequential wealth after a confirmed shift."""
        self.wealth = 1.0
        self.history.clear()


def benjamini_hochberg_fdr(
    p_values: dict[str, float],
    *,
    alpha: float = 0.05,
) -> list[str]:
    """Return axis names that remain significant after Benjamini-Hochberg FDR control."""
    if not p_values:
        return []
    items = sorted(p_values.items(), key=lambda kv: kv[1])
    m = len(items)
    max_k = -1
    for rank, (_, p) in enumerate(items, start=1):
        if p <= (rank / m) * alpha:
            max_k = rank
    if max_k == -1:
        return []
    return [name for name, _ in items[:max_k]]


@dataclass(frozen=True)
class DriftVerdict:
    """Complete statistical drift evaluation output."""

    drifted: bool
    severity: Literal["none", "info", "warning", "critical"]
    energy_stat: float
    p_value: float
    confidence_pct: float
    e_value: float
    drifted_axes: list[str]
    radar_diff: Radar8Axis


def detect_drift(
    *,
    baseline: list[ActionFingerprintVector],
    current: list[ActionFingerprintVector],
    noise_floor: NoiseFloor | None = None,
    sentinel: EValueSentinel | None = None,
    n_permutations: int = 500,
) -> DriftVerdict:
    """Evaluate drift using Noise Floor + Twin-Sample Permutation + E-value + BH-FDR."""
    if len(baseline) < 2 or len(current) < 2:
        # Not enough data to say anything (e.g. a brand-new agent). Report "none"
        # instead of crashing the scheduled job on an empty matrix.
        return DriftVerdict(
            drifted=False,
            severity="none",
            energy_stat=0.0,
            p_value=1.0,
            confidence_pct=0.0,
            e_value=1.0,
            drifted_axes=[],
            radar_diff=Radar8Axis(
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
    radar = compute_radar_8_axis(current, baseline)
    stat, p_val, conf = twin_sample_permutation_test(
        baseline, current, n_permutations=n_permutations
    )

    active_sentinel = sentinel or EValueSentinel()
    e_wealth, e_triggered = active_sentinel.update(p_val)

    x_mat = vectors_to_matrix(baseline)
    y_mat = vectors_to_matrix(current)
    axis_p: dict[str, float] = {}
    for idx, axis_name in enumerate(AXES):
        col_x = x_mat[:, idx]
        col_y = y_mat[:, idx]
        if np.all(col_x == col_x[0]) and np.all(col_y == col_y[0]) and col_x[0] == col_y[0]:
            axis_p[axis_name] = 1.0
        else:
            _, ap = mannwhitneyu(col_x, col_y, alternative="two-sided")
            axis_p[axis_name] = float(ap)

    drifted_axes = benjamini_hochberg_fdr(axis_p, alpha=0.05)
    above_noise = True if noise_floor is None else stat > max(noise_floor.p95_distance, 1e-6)

    if above_noise and (e_triggered or p_val <= 0.01) and drifted_axes:
        severity: Literal["none", "info", "warning", "critical"] = (
            "critical" if p_val <= 0.01 or len(drifted_axes) >= 2 else "warning"
        )
        drifted = True
    elif above_noise and p_val <= 0.05 and drifted_axes:
        severity = "info"
        drifted = True
    else:
        severity = "none"
        drifted = False

    return DriftVerdict(
        drifted=drifted,
        severity=severity,
        energy_stat=stat,
        p_value=p_val,
        confidence_pct=conf,
        e_value=e_wealth,
        drifted_axes=drifted_axes,
        radar_diff=radar,
    )
