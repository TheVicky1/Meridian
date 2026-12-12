import { describe, expect, it } from "vitest";
import {
  clamp,
  easeOut,
  progressInRange,
  sectionProgress,
  smoothstep,
} from "./scroll";

describe("clamp", () => {
  it("clamps both ends and passes mid values", () => {
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.4, 0, 1)).toBe(0.4);
  });
});

describe("progressInRange", () => {
  it("is 0 before, 1 after, linear within", () => {
    expect(progressInRange(0.1, 0.25, 0.55)).toBe(0);
    expect(progressInRange(0.25, 0.25, 0.55)).toBe(0);
    expect(progressInRange(0.4, 0.25, 0.55)).toBeCloseTo(0.5);
    expect(progressInRange(0.55, 0.25, 0.55)).toBe(1);
    expect(progressInRange(0.9, 0.25, 0.55)).toBe(1);
  });
  it("handles degenerate range as a step", () => {
    expect(progressInRange(0.4, 0.5, 0.5)).toBe(0);
    expect(progressInRange(0.6, 0.5, 0.5)).toBe(1);
  });
});

describe("smoothstep", () => {
  it("hits 0, 0.5, 1", () => {
    expect(smoothstep(0, 1, -1)).toBe(0);
    expect(smoothstep(0, 1, 0.5)).toBeCloseTo(0.5);
    expect(smoothstep(0, 1, 2)).toBe(1);
    expect(smoothstep(2, 4, 3)).toBeCloseTo(0.5);
  });
});

describe("easeOut", () => {
  it("has fixed endpoints and is monotonic", () => {
    expect(easeOut(0)).toBeCloseTo(0, 5);
    expect(easeOut(1)).toBeCloseTo(1, 5);
    let prev = 0;
    for (let i = 1; i <= 20; i++) {
      const v = easeOut(i / 20);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
  it("matches cubic-bezier(.2,.7,.2,1) within 0.01", () => {
    // reference values computed from the bezier curve
    expect(Math.abs(easeOut(0.25) - 0.7274)).toBeLessThan(0.01);
    expect(Math.abs(easeOut(0.5) - 0.9296)).toBeLessThan(0.01);
    expect(Math.abs(easeOut(0.75) - 0.9875)).toBeLessThan(0.01);
  });
});

describe("sectionProgress", () => {
  const vh = 900;
  const h = 2000;
  it("is 0 when section top is at/after viewport top", () => {
    expect(sectionProgress(0, h, vh)).toBe(0);
    expect(sectionProgress(500, h, vh)).toBe(0);
  });
  it("is 1 when section bottom hits viewport bottom", () => {
    expect(sectionProgress(-(h - vh), h, vh)).toBe(1);
    expect(sectionProgress(-5000, h, vh)).toBe(1);
  });
  it("is linear in between", () => {
    expect(sectionProgress(-(h - vh) / 2, h, vh)).toBeCloseTo(0.5);
  });
  it("returns 0 when section is not taller than viewport", () => {
    expect(sectionProgress(-100, 900, 900)).toBe(0);
  });
});
