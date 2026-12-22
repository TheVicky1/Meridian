import type { Weather } from "@/lib/api";
import { fixed } from "@/lib/format";

export const SERIES = ["claude", "gpt", "gemini"] as const;
export type Series = (typeof SERIES)[number];

const W = 1120;
const PLOT_W = W - 60; // room on the right for the direct label
const H = 160;

function minutes(hour: string): number {
  if (typeof hour !== "string") return NaN;
  const [h, m] = hour.split(":").map(Number);
  return h * 60 + (m || 0);
}

/** The index where the line first falls by more than 5 points, or -1. */
function dropIndex(values: number[]): number {
  for (let i = 1; i < values.length; i++) if (values[i - 1] - values[i] > 5) return i;
  return -1;
}

/** Up to five evenly spread indices for x labels, always including the first and last. */
function labelIndices(n: number): number[] {
  if (n <= 5) return Array.from({ length: n }, (_, i) => i);
  return Array.from(new Set([0, 1, 2, 3, 4].map((k) => Math.round((k / 4) * (n - 1)))));
}

export function StabilityChart({ points, series, degraded }: { points: Weather["timeline_24h"]; series: Series; degraded: boolean }) {
  // Skip readings with no number for this line (or an unreadable hour) so no coordinate is NaN.
  const usable = points.filter((p) => Number.isFinite(p[series]) && Number.isFinite(minutes(p.hour)));
  if (usable.length < 2) return <p className="fog s13">Not enough readings yet.</p>;

  const values = usable.map((p) => p[series]);
  const ts = usable.map((p) => minutes(p.hour));
  const t0 = ts[0];
  const span = Math.max(1, ts[ts.length - 1] - t0);
  const lo = Math.max(0, Math.floor((Math.min(...values) - 6) / 10) * 10);
  const hi = Math.min(100, Math.max(...values) + 2);
  const x = (i: number) => ((ts[i] - t0) / span) * PLOT_W;
  const y = (v: number) => H - ((v - lo) / Math.max(1, hi - lo)) * H;
  const path = (from: number, to: number) =>
    values
      .slice(from, to + 1)
      .map((v, k) => `${k ? "L" : "M"}${x(from + k).toFixed(1)} ${y(v).toFixed(1)}`)
      .join(" ");

  const last = values.length - 1;
  const drop = degraded ? dropIndex(values) : -1;
  // The red segment starts at the last healthy reading so the fall itself is red.
  const split = drop > 0 ? drop - 1 : last;

  return (
    <svg
      viewBox={`0 -24 ${W} ${H + 60}`}
      width="100%"
      style={{ display: "block", marginTop: 16, overflow: "visible", maxWidth: W }}
      role="img"
      aria-label={`${series} stability over the last 24 hours, from ${fixed(values[0], 1)} to ${fixed(values[last], 1)} out of 100`}
    >
      <line x1={0} x2={PLOT_W} y1={H} y2={H} style={{ stroke: "var(--rule)" }} />
      <text x={0} y={y(values[0]) - 12} style={{ fill: "var(--fog)" }} fontSize={13}>
        {fixed(values[0], 1)}
      </text>
      {drop > 0 && (
        <>
          <line x1={x(drop)} x2={x(drop)} y1={y(values[split]) - 20} y2={H} style={{ stroke: "#3a3a36" }} strokeDasharray="2 3" />
          <text x={x(drop) - 8} y={y(values[split]) - 26} style={{ fill: "var(--fog)" }} fontSize={13} textAnchor="end">
            {usable[drop].hour} shift
          </text>
        </>
      )}
      <path d={path(0, split)} fill="none" style={{ stroke: "var(--paper)" }} strokeWidth={1.5} strokeLinejoin="round" />
      {split < last && <path d={path(split, last)} fill="none" style={{ stroke: "var(--drift)" }} strokeWidth={1.5} strokeLinejoin="round" />}
      <text x={x(last) + 12} y={y(values[last]) + 4} style={{ fill: "var(--paper)" }} fontSize={13}>
        {fixed(values[last], 1)}
      </text>
      {labelIndices(usable.length).map((i, k, arr) => (
        <text
          key={i}
          x={x(i)}
          y={H + 24}
          style={{ fill: "var(--fog)" }}
          fontSize={12}
          textAnchor={k === 0 ? "start" : k === arr.length - 1 ? "end" : "middle"}
        >
          {usable[i].hour}
        </text>
      ))}
    </svg>
  );
}
