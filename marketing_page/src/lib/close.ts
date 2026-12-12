/** Pure maths for the closing scene (SPEC §3.10): chronometer hands and the scrubbed statement. */

import { clamp } from "./scroll";

const TAU = Math.PI * 2;

export type HandAngles = { hour: number; minute: number; second: number };

/** Hand angles in radians, clockwise from twelve, on UTC. The seconds hand ticks whole seconds. */
export function handAngles(date: Date): HandAngles {
  const s = date.getUTCSeconds();
  const m = date.getUTCMinutes() + s / 60;
  const h = (date.getUTCHours() % 12) + m / 60;
  return { hour: (h / 12) * TAU, minute: (m / 60) * TAU, second: (s / 60) * TAU };
}

/** Viewport fractions where the statement's top starts / finishes the scrub. */
const START = 0.9;
const END = 0.4;

/** 0..1 scrub of the statement from its top's position in the viewport. */
export function statementProgress(rectTop: number, viewportHeight: number): number {
  const a = viewportHeight * START;
  const b = viewportHeight * END;
  return clamp((a - rectTop) / (a - b), 0, 1);
}

/** 0..1 fog→paper level of word `i` of `n` at scrub `p`: words light one after another. */
export function wordLevel(p: number, i: number, n: number): number {
  return clamp(p * n - i, 0, 1);
}
