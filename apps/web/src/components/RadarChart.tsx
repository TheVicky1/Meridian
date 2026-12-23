"use client";

import { AXES, AXIS_LABEL, type Radar } from "@/lib/api";

const SIZE = 300;
const C = SIZE / 2;
const R = 104; // radius of the 2x ring; the baseline (1.0) sits at half of it
const BAND = 0.15; // ±15% noise floor, same as the fingerprint table

const SHORT: Record<(typeof AXES)[number], string> = {
  file_reads_per_edit: "File reads",
  thinking_length: "Thinking",
  checks_before_write_actions: "Checks",
  cost_per_task: "Cost",
  steps_per_task: "Steps",
  tests_run_before_done: "Tests",
  latency: "Latency",
  refusal_rate: "Refusals",
};

function point(i: number, ratio: number, clamp = true): [number, number] {
  const a = (Math.PI * 2 * i) / AXES.length - Math.PI / 2;
  const clamped = clamp ? Math.max(0, Math.min(2, ratio)) : Math.max(0, ratio);
  const r = (clamped / 2) * R;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

const poly = (ratios: number[]) => ratios.map((v, i) => point(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");

/**
 * The agent's latest behaviour on 8 axes against its own baseline. Each axis is a ratio:
 * 1.0 is the baseline (the inner dashed ring), the outer ring is twice the baseline.
 * The shaded ring is the ±15% noise floor; a point outside it is a real change and turns red.
 */
export function RadarChart({ latest, baseline }: { latest: Radar; baseline: Radar }) {
  const ratios = AXES.map((a) => {
    const base = baseline[a];
    const cur = latest[a];
    if (typeof base !== "number" || typeof cur !== "number" || !Number.isFinite(base) || !Number.isFinite(cur)) return 1;
    return Math.abs(base) < 1e-6 ? (cur > 0 ? 2 : 1) : cur / base;
  });
  const ones = AXES.map(() => 1);
  const out = ratios.map((v) => Math.abs(v - 1) > BAND);
  return (
    <figure style={{ margin: 0 }}>
      <svg
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width="100%"
        style={{ display: "block", maxWidth: 340, overflow: "visible" }}
        role="img"
        aria-label={`Latest behaviour against baseline: ${AXES.map((a, i) => `${AXIS_LABEL[a]} ${Math.round(ratios[i] * 100)}%`).join(", ")}`}
      >
        {/* noise band and rings */}
        <circle cx={C} cy={C} r={(R / 2) * (1 + BAND)} style={{ fill: "#141412" }} />
        <circle cx={C} cy={C} r={(R / 2) * (1 - BAND)} style={{ fill: "var(--night)" }} />
        <circle cx={C} cy={C} r={R} style={{ fill: "none", stroke: "var(--rule)" }} />
        {AXES.map((_, i) => {
          const [x, y] = point(i, 2);
          return <line key={i} x1={C} y1={C} x2={x} y2={y} style={{ stroke: "var(--line)" }} />;
        })}
        <polygon points={poly(ones)} style={{ fill: "none", stroke: "var(--fog)", strokeDasharray: "3 4" }} />
        <polygon points={poly(ratios)} style={{ fill: "rgba(245,244,239,0.06)", stroke: "var(--paper)", strokeWidth: 1.5 }} />
        {ratios.map((v, i) => {
          const [x, y] = point(i, v);
          return <circle key={i} cx={x} cy={y} r={out[i] ? 4 : 3} style={{ fill: out[i] ? "var(--drift)" : "var(--paper)" }} />;
        })}
        {AXES.map((a, i) => {
          const [x, y] = point(i, 2.35, false);
          const anchor = Math.abs(x - C) < 4 ? "middle" : x > C ? "start" : "end";
          return (
            <text
              key={a}
              x={x}
              y={y + 4}
              textAnchor={anchor}
              fontSize={11}
              style={{ fill: out[i] ? "var(--paper)" : "var(--fog)" }}
            >
              {SHORT[a]}
            </text>
          );
        })}
      </svg>
      <figcaption className="fog s13" style={{ marginTop: 8, lineHeight: "20px" }}>
        Dashed ring is the baseline. The line is the latest sessions; red points moved more than the ±15% noise floor.
      </figcaption>
    </figure>
  );
}
