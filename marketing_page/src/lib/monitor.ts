import { mulberry32 } from "./graticule";

/**
 * Monitor (SPEC §3.5): six agent lanes stream tool-call ticks left→right
 * through the yellow scanner; a findings log announces what was measured.
 *
 * Everything is a pure function of one clock `t` (seconds). A tick on slot `j`
 * of a lane crosses the scanner at `t = j / SLOTS_PER_SECOND` (mod PERIOD);
 * on screen it sits at `scannerX + SPEED * (t - crossing)`.
 */

export const LANES = [
  "refund-bot-prod",
  "code-fixer-v2",
  "support-triage",
  "claims-intake",
  "sdr-outreach",
  "docs-agent",
] as const;

/** Stream speed, px/s. */
export const SPEED = 90;
/** Tick pitch, px: 2px wide + 4px gap. */
export const TICK_PITCH = 6;
export const TICK_WIDTH = 2;
/** Slots crossing the scanner per second (SPEED / TICK_PITCH). */
export const SLOTS_PER_SECOND = SPEED / TICK_PITCH;
/** Tick height by kind: 0 idle, 1 read, 2 write, 3 other. */
export const KIND_HEIGHT = [0, 10, 22, 15] as const;

export const ROW_INTERVAL = 2.4;
/** A red row lands this long after its session starts crossing. */
export const ROW_LAG = 0.6;
/** Time of row 0; rows k < 0 are already in the log when the clock starts. */
export const FIRST_ROW_AT = 1.2;

export type Tone = "drift" | "pass";
export type RowTemplate = {
  title: string;
  meta: string;
  tone: Tone;
  /** Lane whose crossing announces the row, or null (no session behind it). */
  lane: number | null;
};

export const ROW_TEMPLATES: readonly RowTemplate[] = [
  { title: "Silent drift detected", meta: "code-fixer-v2 · 99.2% · effort 91%", tone: "drift", lane: 1 },
  // A golden-set replay is a pass; its white crossing runs on docs-agent.
  { title: "Golden set replayed", meta: "pass^5 · fidelity 96%", tone: "pass", lane: 5 },
  { title: "Refund issued without order check", meta: "refund-bot-prod · rule broken · paged", tone: "drift", lane: 0 },
  { title: "Canary within noise floor", meta: "support-triage · e-value 1.3", tone: "pass", lane: 2 },
  // A provider notice, not a session: no lane, no crossing.
  { title: "Model retiring Jan 14", meta: "gpt-4o · migration report started", tone: "drift", lane: null },
  { title: "Circuit breaker tripped", meta: "claims-intake · failover to backup route", tone: "drift", lane: 3 },
];

/** Schedule period: four full template cycles (57.6s). */
export const PERIOD = ROW_INTERVAL * ROW_TEMPLATES.length * 4;
export const SLOTS = Math.round(PERIOD * SLOTS_PER_SECOND);
/** Minimum idle run between sessions, slots. */
export const MIN_IDLE_SLOTS = 6;

const mod = (a: number, n: number) => ((a % n) + n) % n;

export function templateIndex(k: number): number {
  return mod(k, ROW_TEMPLATES.length);
}

export function rowTime(k: number): number {
  return FIRST_ROW_AT + k * ROW_INTERVAL;
}

/** Newest row index whose time has arrived at `t`. */
export function latestRow(t: number): number {
  return Math.floor((t - FIRST_ROW_AT) / ROW_INTERVAL + 1e-9);
}

/** Integer hash → [0, 1). */
function hash01(k: number): number {
  let x = Math.imul((k | 0) ^ 0x2c1b3c6d, 0x297a2d39) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

const CLOCK_BASE = 14 * 3600 + 22 * 60 + 7; // 14:22:07 UTC at row 0
const CLOCK_STEP = 33;
const CLOCK_JITTER = 7; // step 33 ± 14 → 19..47 s

/** Simulated UTC clock of row k, seconds since midnight (unwrapped). */
export function rowClock(k: number): number {
  const j = Math.floor(hash01(k) * (2 * CLOCK_JITTER + 1)) - CLOCK_JITTER;
  return CLOCK_BASE + CLOCK_STEP * k + j;
}

export function formatClock(sec: number): string {
  const s = mod(Math.floor(sec), 86400);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}

/** Slot whose tick crosses the scanner at time `t`. */
export function slotIndex(t: number): number {
  return mod(Math.round(t * SLOTS_PER_SECOND), SLOTS);
}

/** Slot where row k's session starts crossing (ROW_LAG before the row). */
export function anchorSlot(k: number): number {
  return slotIndex(rowTime(k) - ROW_LAG);
}

export type Session = { start: number; length: number; red: boolean };
export type Schedule = {
  /** Per lane: tool-call kind per slot (0 idle, 1 read, 2 write, 3 other). */
  kind: Uint8Array[];
  /** Per lane: 1 where the tick belongs to a drifted session. */
  red: Uint8Array[];
  sessions: Session[][];
};

export const DEFAULT_SEED = 0x4d455249;

export function buildSchedule(seed: number = DEFAULT_SEED): Schedule {
  const rng = mulberry32(seed);
  const randint = (a: number, b: number) => a + Math.floor(rng() * (b - a + 1));
  const rowsPerPeriod = Math.round(PERIOD / ROW_INTERVAL);

  const kind: Uint8Array[] = [];
  const red: Uint8Array[] = [];
  const sessions: Session[][] = [];

  for (let l = 0; l < LANES.length; l++) {
    const K = new Uint8Array(SLOTS);
    const R = new Uint8Array(SLOTS);
    const list: Session[] = [];

    const place = (start: number, length: number, isRed: boolean) => {
      // Healthy: reads (2–5) before each write. Drifted: 0–1 reads per write.
      let j = 0;
      while (j < length) {
        const reads = isRed ? randint(0, 1) : randint(2, 5);
        for (let r = 0; r < reads && j < length; r++) K[(start + j++) % SLOTS] = 1;
        if (j < length) K[(start + j++) % SLOTS] = 2;
        if (rng() < (isRed ? 0.3 : 0.45)) {
          const others = randint(1, 2);
          for (let o = 0; o < others && j < length; o++) K[(start + j++) % SLOTS] = 3;
        }
      }
      if (isRed) for (let i = 0; i < length; i++) R[(start + i) % SLOTS] = 1;
      list.push({ start: start % SLOTS, length, red: isRed });
    };

    const anchors: { start: number; red: boolean }[] = [];
    for (let k = 0; k < rowsPerPeriod; k++) {
      const tpl = ROW_TEMPLATES[templateIndex(k)];
      if (tpl.lane === l) anchors.push({ start: anchorSlot(k), red: tpl.tone === "drift" });
    }
    if (anchors.length === 0) anchors.push({ start: randint(0, SLOTS - 1), red: false });
    anchors.sort((a, b) => a.start - b.start);

    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i];
      const next = i + 1 < anchors.length ? anchors[i + 1].start : anchors[0].start + SLOTS;
      const room = next - a.start - MIN_IDLE_SLOTS;
      const len = Math.min(randint(12, 24), room);
      place(a.start, len, a.red);
      let cursor = a.start + len + randint(MIN_IDLE_SLOTS, 26);
      for (;;) {
        const remaining = next - MIN_IDLE_SLOTS - cursor;
        if (remaining < 8) break;
        let n = Math.min(randint(10, 32), remaining);
        // Don't leave a sliver too short for another session or a clean gap.
        if (remaining - n < 8 + MIN_IDLE_SLOTS && remaining - n > 0) n = remaining;
        place(cursor, n, false);
        cursor += n + randint(MIN_IDLE_SLOTS, 26);
      }
    }

    list.sort((a, b) => a.start - b.start);
    kind.push(K);
    red.push(R);
    sessions.push(list);
  }
  return { kind, red, sessions };
}

/** Reduced-motion frame: the drifted code-fixer-v2 session is mid-crossing. */
export const STATIC_TIME = rowTime(0) + 0.35;
