/** Clamp v into [min, max]. */
export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** Linear 0..1 progress of p within [start, end], clamped. Degenerate range acts as a step. */
export function progressInRange(p: number, start: number, end: number): number {
  if (end === start) return p < start ? 0 : 1;
  return clamp((p - start) / (end - start), 0, 1);
}

/** Hermite smoothstep between e0 and e1. */
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = progressInRange(x, e0, e1);
  return t * t * (3 - 2 * t);
}

const X1 = 0.2;
const Y1 = 0.7;
const X2 = 0.2;
const Y2 = 1;

function bez(a: number, b: number, t: number): number {
  const u = 1 - t;
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
}

/**
 * Ease-out matching CSS cubic-bezier(.2,.7,.2,1) (the --ease-out token).
 * Solves x(t) = input by bisection; error is below 1e-4 (tests allow 0.01).
 */
export function easeOut(t: number): number {
  const x = clamp(t, 0, 1);
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 32; i++) {
    const mid = (lo + hi) / 2;
    if (bez(X1, X2, mid) < x) lo = mid;
    else hi = mid;
  }
  return bez(Y1, Y2, (lo + hi) / 2);
}

/**
 * Progress through a sticky scene: 0 when the section top reaches the viewport
 * top, 1 when its bottom reaches the viewport bottom. Clamped.
 */
export function sectionProgress(
  rectTop: number,
  rectHeight: number,
  viewportHeight: number,
): number {
  const range = rectHeight - viewportHeight;
  if (range <= 0) return 0;
  return clamp(-rectTop / range, 0, 1);
}
