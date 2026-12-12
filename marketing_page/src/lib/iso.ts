import { clamp, easeOut, progressInRange, smoothstep } from "./scroll";

const COS30 = Math.cos(Math.PI / 6);
const SIN30 = 0.5;

/**
 * Standard 30° isometric projection. Plate-plane x runs right-down, y runs
 * left-down, z is straight up (screen y grows downwards).
 */
export function isoProject(x: number, y: number, z = 0): { x: number; y: number } {
  return { x: (x - y) * COS30 + 0, y: (x + y) * SIN30 - z + 0 };
}

/** SVG `matrix(a b c d e f)` equivalent of `isoProject` for z = 0. */
export const ISO_MATRIX: readonly [number, number, number, number, number, number] = [
  COS30,
  SIN30,
  -COS30,
  SIN30,
  0,
  0,
];

/**
 * Horizontal half-extent on screen of a projected rounded square (side `size`,
 * corner radius `radius`): the left/right corners, where leader lines land.
 */
export function plateSideX(size: number, radius: number): number {
  return (size - 2 * radius) * COS30 + radius * Math.SQRT2 * COS30;
}

/** SPEC §3.6: compressed until 0.15, separates with --ease-out until 0.55. */
export const SEPARATE_START = 0.15;
export const SEPARATE_END = 0.55;
/** SPEC §3.6: callouts appear one by one within 0.35–0.75. */
export const CALLOUT_START = 0.35;
export const CALLOUT_END = 0.75;

/** 0..1 separation of the stack at scroll progress p (eased). */
export function separation(p: number): number {
  const t = progressInRange(p, SEPARATE_START, SEPARATE_END);
  // Exact endpoints: the bisection ease is only accurate to ~1e-8.
  return t <= 0 ? 0 : t >= 1 ? 1 : easeOut(t);
}

/**
 * Vertical offsets (top plate first) of `count` plates centred on 0. The
 * centre-to-centre gap eases from `compressedGap` to `expandedGap`.
 */
export function plateOffsets(
  p: number,
  count: number,
  compressedGap: number,
  expandedGap: number,
): number[] {
  const s = separation(clamp(p, 0, 1));
  const gap = compressedGap + (expandedGap - compressedGap) * s;
  const mid = (count - 1) / 2;
  return Array.from({ length: count }, (_, i) => (i - mid) * gap + 0);
}

/**
 * 0..1 reveal of callout `index` (top to bottom). Windows overlap a little and
 * are staggered evenly so the first starts at 0.35 and the last ends at 0.75.
 */
export function calloutVisibility(p: number, index: number, count: number): number {
  const span = CALLOUT_END - CALLOUT_START;
  if (count <= 1) return progressInRange(p, CALLOUT_START, CALLOUT_END);
  const win = Math.min(span, (span / count) * 1.6);
  const step = (span - win) / (count - 1);
  const start = CALLOUT_START + index * step;
  return progressInRange(p, start, start + win);
}

/** 0..1 opacity of plate `index`'s inner drawing as the stack separates (top first). */
export function drawingOpacity(p: number, index: number, count: number): number {
  const span = SEPARATE_END - SEPARATE_START;
  const win = span / 2;
  const step = count > 1 ? (span - win) / (count - 1) : 0;
  const start = SEPARATE_START + index * step;
  return smoothstep(start, start + win, p);
}
