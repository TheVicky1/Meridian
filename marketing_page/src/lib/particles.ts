/**
 * Pure per-dot state for the hero "Transit" globe (SPEC §3.2). The canvas
 * inlines the same maths into typed-array loops; these are the reference.
 */
import { easeOut, progressInRange, smoothstep } from "./scroll";

/** Load sequence (seconds). */
export const NOISE_FADE_END = 0.4;
export const CONDENSE_START = 0.4;
export const CONDENSE_END = 2.2;
/** Each dot's own travel time; the rest of the window is spent on stagger. */
export const DOT_TRAVEL = 0.95;
export const ARC_DRAW_START = 1.6;
export const ARC_DRAW_END = 2.6;

/** Drift beat. */
export const DRIFT_START = 0.25;
export const DRIFT_END = 0.55;
export const MAX_DRIFT_DEG = 9;
export const CHIPS_START = 0.45;
export const CHIPS_END = 0.7;

type Kind = "meridian" | "parallel";

/**
 * 0..1 travel from noise home to graticule home at time `t` (s). Delay is
 * proportional to latitude, north pole first, so lines condense pole to pole;
 * `jitter` in [0,1) adds a little per-dot looseness inside the window.
 * Eased with --ease-out.
 */
export function loadProgress(dotLat: number, t: number, jitter = 0): number {
  const span = CONDENSE_END - CONDENSE_START - DOT_TRAVEL;
  const order = (90 - dotLat) / 180; // 0 at north pole, 1 at south pole
  const start = CONDENSE_START + (order * 0.86 + jitter * 0.14) * span;
  const local = (t - start) / DOT_TRAVEL;
  if (local <= 0) return 0;
  if (local >= 1) return 1;
  return easeOut(local);
}

/**
 * Longitude offset (degrees, negative = lagging the rotation, a "late star")
 * for dots on the drifted meridian. Grows p 0.25 -> 0.55 up to 9 degrees: bowed
 * (largest at the equator) and frayed by per-dot `noise` in [0,1].
 */
export function driftOffset(
  dot: { kind: Kind; lineIndex: number; lat: number; noise: number },
  p: number,
  driftLineIndex: number,
): number {
  if (driftLineIndex < 0 || dot.kind !== "meridian" || dot.lineIndex !== driftLineIndex) return 0;
  const s = smoothstep(DRIFT_START, DRIFT_END, p);
  if (s === 0) return 0;
  return -MAX_DRIFT_DEG * s * driftShape(Math.cos((dot.lat * Math.PI) / 180), dot.noise);
}

/**
 * Per-dot share (0..1] of the full drift: bowed toward the equator, frayed by
 * noise. Scalar so the canvas loop can use it without allocating.
 */
export function driftShape(cosLat: number, noise: number): number {
  return 0.2 + 0.4 * cosLat + 0.4 * noise;
}

/** Brightness bump 0..1 for a dot `screenX` near the transit arc at `arcX`. */
export function transitBoost(screenX: number, arcX: number, width: number): number {
  if (width <= 0) return 0;
  const d = (screenX - arcX) / width;
  if (d <= -1 || d >= 1) return 0;
  const k = 1 - d * d;
  return k * k;
}

/** Drifted dots turn red once they have crossed the arc (and stay red). */
export function isDriftRed(
  dot: { kind: Kind; lineIndex: number },
  crossedArc: boolean,
  driftLineIndex: number,
): boolean {
  return (
    crossedArc &&
    driftLineIndex >= 0 &&
    dot.kind === "meridian" &&
    dot.lineIndex === driftLineIndex
  );
}

/** 0..1 reveal of chip `index` of `count`, one after another over p 0.45 -> 0.70. */
export function chipReveal(p: number, index: number, count = 3): number {
  const w = (CHIPS_END - CHIPS_START) / count;
  const a = CHIPS_START + index * w;
  return progressInRange(p, a, a + w);
}
