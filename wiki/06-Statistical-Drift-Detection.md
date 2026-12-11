# Statistical Drift Detection

A 2026 study proved that a single run per test case recovered **0 of 457 confirmed behaviour changes**, and ~50% of reported changes were pure noise. Meanwhile, *AI Stupid Level* had to withdraw **492 false alarms** due to uncalibrated variance.

Meridian solves LLM stochasticity with a **4-stage calibrated statistical pipeline** (`apps/worker/src/meridian_worker/drift/statistics.py`):

---

## 1. Noise Floor Calibration (`C2`)
Before monitoring begins, Meridian runs the baseline model against itself $N$ times on the **Golden Set** and computes the empirical null distribution of pairwise **Energy Distances** (`mean`, `std`, `p95`). Any future shift must exceed `noise_floor.p95_distance` to be considered real.

## 2. Multivariate Energy Distance + Permutation Test (`C3`)
* Each session is mapped to an 8-dimensional standardized vector (`file_reads_per_edit`, `thinking_length`, `tests_run_before_done`, `checks_before_write_actions`, `step_count`, `cost_usd`, `refusal_flag`, `latency_ms`).
* Meridian precomputes the standardized pairwise Euclidean distance matrix and runs a fast **500-iteration permutation test** to output an exact `p_value` and `confidence_pct`.

## 3. Always-On Sequential E-Value Sentinel (`C4`)
Checking every hour creates a multiple-testing trap under fixed `p < 0.05` thresholds. Meridian converts sequential test results into an **e-process** (`wealth = prod(0.5 * p^(-0.5))`):
* Normal runs do not accumulate false-positive wealth.
* Consecutive genuine shifts compound exponentially past the threshold (`>= 20.0`).
* Calling `reset_baseline()` cleanly resets wealth after an incident is acknowledged.

## 4. Benjamini-Hochberg FDR Control
To pinpoint *which* specific behaviours shifted without false discoveries across 8+ simultaneous metrics, per-axis Mann-Whitney U p-values are filtered through **Benjamini-Hochberg FDR** (`alpha = 0.05`).

## 5. Cross-Customer Drift Network (`C10`)
Organizations optionally publish **zero-PII, numeric-only deltas** (`{provider, model_id, region, timestamp_bucket, metric_deltas}`). When $\ge K$ independent organizations shift in the same window, Meridian emits a `SystemicDriftAlert` - powering the public **Model Change Index / Weather Report**.
