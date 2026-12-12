import { describe, expect, it } from "vitest";
import {
  chipReveal,
  driftOffset,
  driftShape,
  isDriftRed,
  loadProgress,
  MAX_DRIFT_DEG,
  transitBoost,
} from "./particles";

describe("loadProgress", () => {
  it("is 0 for every latitude until 0.4s", () => {
    for (const lat of [90, 45, 0, -45, -90]) {
      expect(loadProgress(lat, 0)).toBe(0);
      expect(loadProgress(lat, 0.4)).toBe(0);
    }
  });

  it("is 1 for every latitude (and jitter) by 2.2s", () => {
    for (const lat of [90, 45, 0, -45, -90]) {
      for (const j of [0, 0.5, 0.999]) {
        expect(loadProgress(lat, 2.2, j)).toBe(1);
        expect(loadProgress(lat, 5, j)).toBe(1);
      }
    }
  });

  it("condenses pole to pole: north leads, south trails", () => {
    const t = 1.1;
    const n = loadProgress(80, t);
    const eq = loadProgress(0, t);
    const s = loadProgress(-80, t);
    expect(n).toBeGreaterThan(eq);
    expect(eq).toBeGreaterThan(s);
  });

  it("the north pole starts right at 0.4s; the south pole is still home later", () => {
    expect(loadProgress(90, 0.45)).toBeGreaterThan(0);
    expect(loadProgress(-90, 1.1)).toBe(0);
  });

  it("is monotonic in time and stays within [0,1]", () => {
    let prev = 0;
    for (let t = 0; t <= 2.4; t += 0.01) {
      const v = loadProgress(-20, t, 0.3);
      expect(v).toBeGreaterThanOrEqual(prev - 1e-9);
      expect(v).toBeLessThanOrEqual(1);
      prev = v;
    }
  });
});

describe("driftOffset", () => {
  const dot = { kind: "meridian" as const, lineIndex: 5, lat: 0, noise: 1 };

  it("is 0 before p 0.25", () => {
    expect(driftOffset(dot, 0, 5)).toBe(0);
    expect(driftOffset(dot, 0.25, 5)).toBe(0);
  });

  it("reaches the full -9deg lag (late, against rotation) at p >= 0.55", () => {
    expect(MAX_DRIFT_DEG).toBe(9);
    expect(driftOffset(dot, 0.55, 5)).toBeCloseTo(-9);
    expect(driftOffset(dot, 1, 5)).toBeCloseTo(-9);
  });

  it("never exceeds 9deg and grows monotonically with p", () => {
    let prev = 0;
    for (let p = 0; p <= 1; p += 0.01) {
      for (const noise of [0, 0.5, 1]) {
        for (const lat of [-80, 0, 80]) {
          const v = driftOffset({ ...dot, noise, lat }, p, 5);
          expect(Math.abs(v)).toBeLessThanOrEqual(9 + 1e-9);
          expect(v).toBeLessThanOrEqual(0);
        }
      }
      const v = driftOffset(dot, p, 5);
      expect(v).toBeLessThanOrEqual(prev + 1e-9);
      prev = v;
    }
  });

  it("varies per dot (noise) so the line frays instead of moving rigidly", () => {
    const a = driftOffset({ ...dot, noise: 0.1 }, 1, 5);
    const b = driftOffset({ ...dot, noise: 0.9 }, 1, 5);
    expect(a).not.toBeCloseTo(b);
  });

  it("is 0 off the drifted meridian, on parallels, or with no drift line", () => {
    expect(driftOffset({ ...dot, lineIndex: 6 }, 1, 5)).toBe(0);
    expect(driftOffset({ ...dot, kind: "parallel" }, 1, 5)).toBe(0);
    expect(driftOffset(dot, 1, -1)).toBe(0);
  });
});

describe("transitBoost", () => {
  it("is 1 on the arc and 0 at or beyond the width", () => {
    expect(transitBoost(500, 500, 20)).toBe(1);
    expect(transitBoost(520, 500, 20)).toBe(0);
    expect(transitBoost(480, 500, 20)).toBe(0);
    expect(transitBoost(900, 500, 20)).toBe(0);
  });

  it("is symmetric, smooth, and between 0 and 1 inside", () => {
    const l = transitBoost(490, 500, 20);
    const r = transitBoost(510, 500, 20);
    expect(l).toBeCloseTo(r);
    expect(l).toBeGreaterThan(0);
    expect(l).toBeLessThan(1);
    expect(transitBoost(495, 500, 20)).toBeGreaterThan(l);
  });

  it("is 0 for a degenerate width", () => {
    expect(transitBoost(500, 500, 0)).toBe(0);
  });
});

describe("driftShape", () => {
  it("is 1 at the equator with full noise and smaller toward the poles", () => {
    expect(driftShape(1, 1)).toBeCloseTo(1);
    expect(driftShape(0, 0)).toBeCloseTo(0.2);
    expect(driftShape(0.5, 0.5)).toBeLessThan(driftShape(1, 0.5));
  });
});

describe("isDriftRed", () => {
  const dot = { kind: "meridian" as const, lineIndex: 3 };
  it("is red only for drifted-meridian dots that crossed the arc", () => {
    expect(isDriftRed(dot, true, 3)).toBe(true);
    expect(isDriftRed(dot, false, 3)).toBe(false);
    expect(isDriftRed(dot, true, 4)).toBe(false);
    expect(isDriftRed(dot, true, -1)).toBe(false);
    expect(isDriftRed({ kind: "parallel", lineIndex: 3 }, true, 3)).toBe(false);
  });
});

describe("chipReveal", () => {
  it("reveals three chips one after another across p 0.45 -> 0.70", () => {
    expect(chipReveal(0.45, 0)).toBe(0);
    expect(chipReveal(0.7, 2)).toBe(1);
    expect(chipReveal(0.5, 0)).toBeGreaterThan(0);
    expect(chipReveal(0.5, 1)).toBe(0);
    expect(chipReveal(0.6, 2)).toBe(0);
    for (let i = 0; i < 3; i++) expect(chipReveal(0.71, i)).toBe(1);
    for (let i = 0; i < 3; i++) expect(chipReveal(0.44, i)).toBe(0);
  });
});

