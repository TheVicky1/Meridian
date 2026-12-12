/** SPEC §3.7 — Figure 1 data (baseline high → medium), verbatim. */

export type Effort = "high" | "medium";

export type RadarAxis = {
  label: string;
  /** Numeric values used for normalisation. */
  high: number;
  medium: number;
  /** Display strings with units. */
  highText: string;
  mediumText: string;
  /** Flagged as shifted by Benjamini–Hochberg on `medium`. */
  flagged: boolean;
};

export const AXES: RadarAxis[] = [
  { label: "Files read per edit", high: 6.6, medium: 2.0, highText: "6.6", mediumText: "2.0", flagged: true },
  { label: "Thinking length", high: 1800, medium: 540, highText: "1,800 tokens", mediumText: "540 tokens", flagged: true },
  { label: "Tests run before done", high: 1.0, medium: 0.4, highText: "1.0", mediumText: "0.4", flagged: true },
  { label: "Checks before writes", high: 1.0, medium: 0.55, highText: "1.0", mediumText: "0.55", flagged: true },
  { label: "Steps per task", high: 14, medium: 6, highText: "14", mediumText: "6", flagged: true },
  { label: "Cost per task", high: 0.031, medium: 0.014, highText: "$0.031", mediumText: "$0.014", flagged: false },
  { label: "Refusal rate", high: 0.4, medium: 0.4, highText: "0.4%", mediumText: "0.4%", flagged: false },
  { label: "Latency", high: 3.9, medium: 2.1, highText: "3.9s", mediumText: "2.1s", flagged: false },
];

export const VERDICT: Record<Effort, { text: string; stats: string }> = {
  high: { text: "Within noise floor", stats: "e-value 1.1" },
  medium: { text: "Drift detected", stats: "99.2% confidence · e-value 27.4" },
};

/** Stack-bisect attribution on `medium`, percent. */
export const BISECT = [
  { key: "effort", v: 91 },
  { key: "model", v: 5 },
  { key: "prompt", v: 2 },
  { key: "tools", v: 2 },
] as const;

export const METHOD_NOTE =
  "50 golden sessions × 3 runs per arm. Energy-distance permutation test (500 permutations), sequential e-value threshold 20, Benjamini–Hochberg at α = 0.05 across 8 axes. Simulated from Meridian’s reproducible March 2026 demo.";
