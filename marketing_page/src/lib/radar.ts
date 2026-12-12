import { clamp } from "./scroll";

/** The baseline value of every axis sits on the 75% ring (SPEC §3.7). */
export const BASELINE_FRACTION = 0.75;

/** Radius fraction for `value` relative to `baseline` (baseline → 0.75), clamped 0..1. */
export function normalise(value: number, baseline: number): number {
  if (!(baseline > 0)) return 0;
  return clamp((value / baseline) * BASELINE_FRACTION, 0, 1);
}

/** Point on axis `i` of `n` at radius `r`; axis 0 points up, axes run clockwise. */
export function axisPoint(i: number, n: number, r: number, cx: number, cy: number): { x: number; y: number } {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}

const round2 = (v: number) => String(Math.round(v * 100) / 100);

/** Closed SVG path through each axis at `values[i]` × `r` (values are radius fractions). */
export function polygonPath(values: number[], r: number, cx: number, cy: number): string {
  if (values.length === 0) return "";
  const n = values.length;
  return (
    values
      .map((v, i) => {
        const p = axisPoint(i, n, v * r, cx, cy);
        return `${i === 0 ? "M" : "L"}${round2(p.x)},${round2(p.y)}`;
      })
      .join("") + "Z"
  );
}

/** Linear interpolation from a to b. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Vertex-wise interpolation between two polygons of radius fractions; t clamped 0..1. */
export function interpolatePolygon(a: number[], b: number[], t: number): number[] {
  if (a.length !== b.length) throw new Error("interpolatePolygon: vertex counts differ");
  const k = clamp(t, 0, 1);
  return a.map((v, i) => lerp(v, b[i], k));
}

/** Relative change from → to, in percent (0 when `from` is 0). */
export function percentChange(from: number, to: number): number {
  if (from === 0) return 0;
  return ((to - from) / from) * 100;
}
