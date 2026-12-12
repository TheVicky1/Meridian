/**
 * Seismograph geometry for the Evidence timeline (SPEC §3.4).
 * Pure functions: calendar → x, a deterministic trace polyline with an
 * excursion per incident, arc-length lookups for scrubbed drawing, and the
 * orthogonal leader lines that tie markers to their columns.
 */

export type Incident = {
  /** "YYYY-MM" (placed mid-month) or "YYYY-MM-DD". */
  date: string;
  /** 0..1; excursion amplitude is proportional to it. */
  severity: number;
};

export type Point = { x: number; y: number };

const DOMAIN_START = "2023-07";
const DOMAIN_END = "2026-04";

function monthIndex(ym: string): number {
  const [y, m] = ym.split("-").map(Number);
  return y * 12 + (m - 1);
}

/**
 * Real calendar position of `date` on an axis of `width` px spanning the start
 * of month `start` to the end of month `end` (both "YYYY-MM", inclusive).
 * A bare month sits at its middle; a full date sits at its day within the month.
 */
export function dateToX(
  date: string,
  width: number,
  start: string = DOMAIN_START,
  end: string = DOMAIN_END,
): number {
  const [y, m, d] = date.split("-").map(Number);
  const months = monthIndex(end) - monthIndex(start) + 1;
  let frac = 0.5;
  if (d !== undefined && !Number.isNaN(d)) {
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    frac = (d - 1) / days;
  }
  return ((y * 12 + (m - 1) - monthIndex(start) + frac) / months) * width;
}

/** Excursion shape: (offset in units, upward displacement as a fraction of amplitude). */
const BURST: ReadonlyArray<readonly [number, number]> = [
  [-3, 0.12],
  [-2, -0.28],
  [-1, 0.62],
  [0, 1],
  [1, -0.82],
  [2, 0.55],
  [3, -0.34],
  [4, 0.2],
  [5, -0.1],
  [6, 0.04],
  [7, 0],
];
const BURST_FROM = BURST[0][0];
const BURST_TO = BURST[BURST.length - 1][0];

/** Calm wiggle, max ±1.92px. */
const WIGGLE = 1.6;
const SAMPLE_STEP = 4;
/** Peak of a severity-1 excursion as a fraction of the box height. */
const MAX_AMP = 0.42;

/** Small deterministic PRNG (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clampTo = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Trace geometry in a `width`×`height` box, rest line at height/2.
 * Returns the polyline and, per incident, its excursion peak (the marker point).
 */
export function traceGeometry(
  incidents: Incident[],
  width: number,
  height: number,
): { points: Point[]; excursions: Point[] } {
  const mid = height / 2;
  const unit = clampTo(width / 420, 1.5, 3.2);
  const amp = MAX_AMP * height;

  const windows = incidents.map((inc) => {
    const x = dateToX(inc.date, width);
    return { x, from: x + BURST_FROM * unit - 1, to: x + BURST_TO * unit + 1, a: inc.severity * amp };
  });

  const points: Point[] = [];
  const rand = rng(0x5e15);
  const steps = Math.ceil(width / SAMPLE_STEP);
  for (let i = 0; i <= steps; i++) {
    const x = Math.min(width, i * SAMPLE_STEP);
    const n = rand() * 2 - 1;
    if (windows.some((w) => x >= w.from && x <= w.to)) continue;
    const y =
      mid -
      WIGGLE * (0.55 * Math.sin(x * 0.13 + 1.3) + 0.3 * Math.sin(x * 0.051 + 0.4) + 0.35 * n);
    points.push({ x, y });
  }

  const excursions: Point[] = [];
  for (const w of windows) {
    for (const [o, f] of BURST) {
      const x = clampTo(w.x + o * unit, 0, width);
      points.push({ x, y: mid - f * w.a });
    }
    excursions.push({ x: w.x, y: mid - w.a });
  }

  points.sort((p, q) => p.x - q.x);
  const unique = points.filter((p, k) => k === 0 || p.x > points[k - 1].x);
  return { points: unique, excursions };
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** SVG path string ("M…L…") for the trace; straight segments only. */
export function buildTracePath(incidents: Incident[], width: number, height: number): string {
  const { points } = traceGeometry(incidents, width, height);
  return points.map((p, k) => `${k === 0 ? "M" : "L"}${r1(p.x)},${r1(p.y)}`).join("");
}

/** Parses an "M x,y L x,y …" polyline path back to points. */
export function parsePath(d: string): Point[] {
  const out: Point[] = [];
  const re = /[ML]\s*(-?[\d.]+)[ ,](-?[\d.]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(d))) out.push({ x: Number(m[1]), y: Number(m[2]) });
  return out;
}

/** Total length of a polyline. */
export function polylineLength(points: Point[]): number {
  let len = 0;
  for (let k = 1; k < points.length; k++) {
    len += Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y);
  }
  return len;
}

/**
 * Arc length from the start of an x-monotonic polyline to the point where it
 * reaches `x` (clamped). Used to scrub `stroke-dashoffset` by horizontal progress.
 */
export function lengthAtX(points: Point[], x: number): number {
  if (points.length === 0 || x <= points[0].x) return 0;
  let len = 0;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (x <= b.x) return len + seg * ((x - a.x) / (b.x - a.x));
    len += seg;
  }
  return len;
}

/**
 * Linearly interpolated `y` along an x-monotonic polyline at `x` (clamped).
 * Used to position the live scanning playhead dot on the trace.
 */
export function yAtX(points: Point[], x: number): number {
  if (points.length === 0) return 0;
  if (x <= points[0].x) return points[0].y;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    if (x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * t;
    }
  }
  return points[points.length - 1].y;
}

/**
 * Orthogonal leader from a marker at (`fromX`, 0) to a column top at
 * (`toX`, `bottom`), turning at `elbowY`.
 */
export function leaderPath(fromX: number, toX: number, elbowY: number, bottom: number): string {
  const f = r1(fromX);
  const t = r1(toX);
  if (f === t) return `M${f},0V${r1(bottom)}`;
  return `M${f},0V${r1(elbowY)}H${t}V${r1(bottom)}`;
}
