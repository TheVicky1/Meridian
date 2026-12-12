import { describe, expect, it } from "vitest";
import { AXES, SHOWN_ROWS } from "./figureData";
import {
  BASELINE_X,
  TAPE,
  dumbbellRows,
  formatDelta,
  lerp,
  percentChange,
  perEdit,
  position,
  tapeColumns,
  tapeOf,
} from "./effortDrift";

describe("tape", () => {
  it("high run: ~7 reads, a check, an edit and a test per edit (6.6 reads per edit)", () => {
    const high = tapeOf("high");
    expect(high.filter((s) => s.kind === "edit")).toHaveLength(5);
    expect(perEdit(high, "read")).toBeCloseTo(6.6, 9);
    expect(perEdit(high, "test")).toBe(1);
    expect(perEdit(high, "check")).toBe(1);
  });

  it("medium run: 2 reads per edit, most tests and checks gone", () => {
    const medium = tapeOf("medium");
    expect(medium.filter((s) => s.kind === "edit")).toHaveLength(5);
    expect(perEdit(medium, "read")).toBeCloseTo(2.0, 9);
    expect(perEdit(medium, "test")).toBeCloseTo(0.4, 9);
    expect(perEdit(medium, "check")).toBeCloseTo(0.6, 9);
  });

  it("the medium run is a subsequence of the high run (ghosts keep their slot)", () => {
    expect(tapeOf("high")).toEqual(TAPE);
    expect(tapeOf("medium")).toEqual(TAPE.filter((s) => s.kept));
    expect(TAPE.length).toBe(48);
    expect(tapeOf("medium").length).toBe(20);
  });

  it("each cycle reads, then checks, then edits, then tests", () => {
    const first = TAPE.filter((s) => s.cycle === 0).map((s) => s.kind);
    expect(first).toEqual(["read", "read", "read", "read", "read", "read", "read", "check", "edit", "test"]);
  });

  it("every edit survives; only reads beyond the first two are dropped", () => {
    for (const s of TAPE) {
      if (s.kind === "edit") expect(s.kept).toBe(true);
    }
    const cycle0 = TAPE.filter((s) => s.cycle === 0 && s.kind === "read");
    expect(cycle0.map((s) => s.kept)).toEqual([true, true, false, false, false, false, false]);
  });

  it("columns: one per slot plus a narrow spacer between cycles", () => {
    const { template, column } = tapeColumns(TAPE);
    expect(template.split(" ")).toHaveLength(48 + 4);
    expect(column[0]).toBe(1);
    const firstOfCycle1 = TAPE.findIndex((s) => s.cycle === 1);
    expect(column[firstOfCycle1]).toBe(firstOfCycle1 + 2);
    expect(column[TAPE.length - 1]).toBe(52);
  });
});

describe("dumbbell", () => {
  it("places the baseline at a fixed x and scales values to it", () => {
    expect(position(6.6, 6.6)).toBeCloseTo(BASELINE_X, 9);
    expect(position(2.0, 6.6)).toBeCloseTo((2 / 6.6) * BASELINE_X, 9);
    expect(position(100, 1)).toBe(1);
    expect(position(1, 0)).toBe(0);
  });

  it("formats deltas with a true minus and no sign for zero", () => {
    expect(formatDelta(-70)).toBe("−70%");
    expect(formatDelta(12.4)).toBe("+12%");
    expect(formatDelta(0.2)).toBe("0%");
    expect(formatDelta(-0.2)).toBe("0%");
  });

  it("sorts flagged rows first, each group by size of change", () => {
    const rows = dumbbellRows(AXES);
    expect(rows).toHaveLength(8);
    expect(rows.map((r) => r.flagged)).toEqual([true, true, true, true, true, false, false, false]);
    expect(rows.map((r) => r.label)).toEqual([
      "Thinking length",
      "Files read per edit",
      "Tests run before done",
      "Steps per task",
      "Checks before writes",
      "Cost per task",
      "Latency",
      "Refusal rate",
    ]);
  });

  it("keeps only the strongest changes when limited", () => {
    const rows = dumbbellRows(AXES, SHOWN_ROWS);
    expect(rows.map((r) => r.label)).toEqual([
      "Thinking length",
      "Files read per edit",
      "Tests run before done",
      "Steps per task",
    ]);
    expect(rows.map((r) => r.deltaText)).toEqual(["−70%", "−70%", "−60%", "−57%"]);
    expect(rows.every((r) => r.flagged)).toBe(true);
    expect(dumbbellRows(AXES, 0)).toEqual([]);
    expect(dumbbellRows(AXES, 99)).toHaveLength(8);
  });

  it("carries positions, delta and text per row", () => {
    const files = dumbbellRows(AXES).find((r) => r.label === "Files read per edit")!;
    expect(files.base).toBe(BASELINE_X);
    expect(files.now).toBeCloseTo((2 / 6.6) * BASELINE_X, 9);
    expect(files.deltaText).toBe("−70%");
    expect(files.highText).toBe("6.6");
    expect(files.mediumText).toBe("2.0");
    const refusal = dumbbellRows(AXES).find((r) => r.label === "Refusal rate")!;
    expect(refusal.now).toBeCloseTo(BASELINE_X, 9);
    expect(refusal.deltaText).toBe("0%");
  });
});

describe("helpers", () => {
  it("lerp and percentChange", () => {
    expect(lerp(6.6, 2, 0)).toBe(6.6);
    expect(lerp(6.6, 2, 1)).toBe(2);
    expect(percentChange(1800, 540)).toBeCloseTo(-70, 9);
    expect(percentChange(0, 5)).toBe(0);
  });
});
