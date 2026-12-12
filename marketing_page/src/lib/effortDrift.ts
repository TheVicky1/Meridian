import { type BehaviourAxis, CYCLES, type Effort, MEDIUM_READS } from "./figureData";
import { clamp } from "./scroll";

export type ActionKind = "read" | "check" | "edit" | "test";

/** One tool call on the high-effort tape; `kept` when the medium run still makes it. */
export type TapeSlot = { kind: ActionKind; cycle: number; kept: boolean };

/** Expand the per-edit cycles into the full high-effort action tape. */
export function buildTape(cycles = CYCLES, mediumReads = MEDIUM_READS): TapeSlot[] {
  const out: TapeSlot[] = [];
  cycles.forEach((c, cycle) => {
    for (let r = 0; r < c.reads; r++) out.push({ kind: "read", cycle, kept: r < mediumReads });
    out.push({ kind: "check", cycle, kept: c.keepCheck });
    out.push({ kind: "edit", cycle, kept: true });
    out.push({ kind: "test", cycle, kept: c.keepTest });
  });
  return out;
}

export const TAPE: TapeSlot[] = buildTape();

/** The actions a run at `effort` makes (medium is a subsequence of high). */
export function tapeOf(effort: Effort, tape = TAPE): TapeSlot[] {
  return effort === "high" ? tape : tape.filter((s) => s.kept);
}

/** Average count of `kind` per edit in `tape`. */
export function perEdit(tape: TapeSlot[], kind: ActionKind): number {
  const edits = tape.filter((s) => s.kind === "edit").length;
  return edits === 0 ? 0 : tape.filter((s) => s.kind === kind).length / edits;
}

/**
 * CSS grid columns for a tape: one `1fr` per action, a narrower spacer between
 * cycles. `column[i]` is the 1-based grid column of slot i.
 */
export function tapeColumns(tape: TapeSlot[], spacer = "0.6fr"): { template: string; column: number[] } {
  const cols: string[] = [];
  const column: number[] = [];
  tape.forEach((s, i) => {
    if (i > 0 && s.cycle !== tape[i - 1].cycle) cols.push(spacer);
    cols.push("1fr");
    column.push(cols.length);
  });
  return { template: cols.join(" "), column };
}

/** Dumbbell track position of the baseline value (0..1 of the track). */
export const BASELINE_X = 0.8;

/** Track position of `value` with the baseline pinned at BASELINE_X, clamped 0..1. */
export function position(value: number, baseline: number): number {
  if (!(baseline > 0)) return 0;
  return clamp((value / baseline) * BASELINE_X, 0, 1);
}

/** Linear interpolation from a to b. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Relative change from → to, in percent (0 when `from` is 0). */
export function percentChange(from: number, to: number): number {
  if (from === 0) return 0;
  return ((to - from) / from) * 100;
}

/** "−70%" (true minus), "+12%", "0%". */
export function formatDelta(pct: number): string {
  const r = Math.round(pct);
  if (r === 0) return "0%";
  return `${r < 0 ? "−" : "+"}${Math.abs(r)}%`;
}

export type DumbbellRow = {
  label: string;
  flagged: boolean;
  /** Track positions 0..1. */
  base: number;
  now: number;
  delta: number;
  deltaText: string;
  highText: string;
  mediumText: string;
};

/**
 * One row per axis (baseline = high, now = medium); flagged first, then by size of
 * change, keeping the first `limit` rows.
 */
export function dumbbellRows(axes: BehaviourAxis[], limit = axes.length): DumbbellRow[] {
  return axes
    .map((a) => {
      const delta = percentChange(a.high, a.medium);
      return {
        label: a.label,
        flagged: a.flagged,
        base: BASELINE_X,
        now: position(a.medium, a.high),
        delta,
        deltaText: formatDelta(delta),
        highText: a.highText,
        mediumText: a.mediumText,
      };
    })
    .sort((x, y) => Number(y.flagged) - Number(x.flagged) || Math.abs(y.delta) - Math.abs(x.delta))
    .slice(0, Math.max(0, limit));
}
