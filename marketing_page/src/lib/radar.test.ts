import { describe, expect, it } from "vitest";
import {
  BASELINE_FRACTION,
  axisPoint,
  interpolatePolygon,
  lerp,
  normalise,
  percentChange,
  polygonPath,
} from "./radar";

describe("normalise", () => {
  it("maps the baseline to the 75% ring", () => {
    expect(BASELINE_FRACTION).toBe(0.75);
    expect(normalise(6.6, 6.6)).toBeCloseTo(0.75, 9);
    expect(normalise(1800, 1800)).toBeCloseTo(0.75, 9);
  });

  it("scales proportionally to the baseline", () => {
    expect(normalise(2.0, 6.6)).toBeCloseTo((2.0 / 6.6) * 0.75, 9);
    expect(normalise(540, 1800)).toBeCloseTo(0.225, 9);
  });

  it("clamps to 0..1", () => {
    expect(normalise(100, 1)).toBe(1);
    expect(normalise(-3, 1)).toBe(0);
  });

  it("returns 0 for a non-positive baseline instead of NaN/Infinity", () => {
    expect(normalise(1, 0)).toBe(0);
    expect(normalise(0, 0)).toBe(0);
  });
});

describe("axisPoint", () => {
  it("puts axis 0 straight up from the centre", () => {
    const p = axisPoint(0, 8, 100, 200, 150);
    expect(p.x).toBeCloseTo(200, 9);
    expect(p.y).toBeCloseTo(50, 9);
  });

  it("runs clockwise (screen coordinates, y down)", () => {
    const right = axisPoint(2, 8, 100, 0, 0);
    expect(right.x).toBeCloseTo(100, 9);
    expect(right.y).toBeCloseTo(0, 9);
    const down = axisPoint(4, 8, 100, 0, 0);
    expect(down.x).toBeCloseTo(0, 9);
    expect(down.y).toBeCloseTo(100, 9);
    const left = axisPoint(6, 8, 100, 0, 0);
    expect(left.x).toBeCloseTo(-100, 9);
    const diag = axisPoint(1, 8, 100, 0, 0);
    expect(diag.x).toBeCloseTo(100 * Math.SQRT1_2, 9);
    expect(diag.y).toBeCloseTo(-100 * Math.SQRT1_2, 9);
  });

  it("returns the centre at radius 0", () => {
    expect(axisPoint(3, 8, 0, 10, 20)).toEqual({ x: 10, y: 20 });
  });
});

describe("polygonPath", () => {
  it("draws a closed path through each axis at fraction × radius", () => {
    const d = polygonPath([1, 0.5, 1, 0.5], 100, 0, 0);
    expect(d).toBe("M0,-100L50,0L0,100L-50,0Z");
  });

  it("rounds coordinates to 2 decimals", () => {
    const d = polygonPath([1, 1, 1], 10, 0, 0);
    expect(d).toBe("M0,-10L8.66,5L-8.66,5Z");
  });

  it("returns an empty string for no values", () => {
    expect(polygonPath([], 100, 0, 0)).toBe("");
  });
});

describe("interpolatePolygon", () => {
  it("returns a at t=0 and b at t=1", () => {
    expect(interpolatePolygon([0.75, 0.5], [0.25, 1], 0)).toEqual([0.75, 0.5]);
    expect(interpolatePolygon([0.75, 0.5], [0.25, 1], 1)).toEqual([0.25, 1]);
  });

  it("interpolates each vertex linearly", () => {
    const mid = interpolatePolygon([0.75, 0.5], [0.25, 1], 0.5);
    expect(mid[0]).toBeCloseTo(0.5, 9);
    expect(mid[1]).toBeCloseTo(0.75, 9);
  });

  it("clamps t to 0..1", () => {
    expect(interpolatePolygon([0], [1], 2)).toEqual([1]);
    expect(interpolatePolygon([0], [1], -1)).toEqual([0]);
  });

  it("throws when the polygons have different vertex counts", () => {
    expect(() => interpolatePolygon([0, 1], [1], 0.5)).toThrow();
  });
});

describe("lerp", () => {
  it("interpolates between two numbers", () => {
    expect(lerp(6.6, 2.0, 0)).toBeCloseTo(6.6, 9);
    expect(lerp(6.6, 2.0, 1)).toBeCloseTo(2.0, 9);
    expect(lerp(0, -70, 0.5)).toBeCloseTo(-35, 9);
  });
});

describe("percentChange", () => {
  it("computes the relative change in percent", () => {
    expect(percentChange(1800, 540)).toBeCloseTo(-70, 9);
    expect(percentChange(1800, 1800)).toBe(0);
  });

  it("returns 0 for a zero base", () => {
    expect(percentChange(0, 5)).toBe(0);
  });
});
