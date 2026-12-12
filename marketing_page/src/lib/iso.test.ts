import { describe, expect, it } from "vitest";
import {
  ISO_MATRIX,
  calloutVisibility,
  drawingOpacity,
  isoProject,
  plateOffsets,
  plateSideX,
  separation,
} from "./iso";

const C30 = Math.cos(Math.PI / 6);

describe("isoProject", () => {
  it("projects the plate axes at 30° and lifts z straight up", () => {
    const x = isoProject(1, 0, 0);
    expect(x.x).toBeCloseTo(C30, 9);
    expect(x.y).toBeCloseTo(0.5, 9);
    const y = isoProject(0, 1, 0);
    expect(y.x).toBeCloseTo(-C30, 9);
    expect(y.y).toBeCloseTo(0.5, 9);
    const z = isoProject(0, 0, 1);
    expect(z.x).toBeCloseTo(0, 9);
    expect(z.y).toBeCloseTo(-1, 9);
  });

  it("defaults z to 0 and maps the origin to the origin", () => {
    expect(isoProject(0, 0)).toEqual({ x: 0, y: 0 });
  });

  it("agrees with ISO_MATRIX (the SVG matrix applied to flat drawings)", () => {
    const [a, b, c, d, e, f] = ISO_MATRIX;
    for (const [px, py] of [
      [3, -7],
      [-40, 12],
      [80, 80],
    ]) {
      const p = isoProject(px, py, 0);
      expect(a * px + c * py + e).toBeCloseTo(p.x, 9);
      expect(b * px + d * py + f).toBeCloseTo(p.y, 9);
    }
  });
});

describe("plateSideX", () => {
  it("is the projected corner for a sharp square", () => {
    // Left corner (-L/2, L/2) projects to x = -L·cos30.
    expect(plateSideX(160, 0)).toBeCloseTo(160 * C30, 9);
  });

  it("pulls in by the rounded corner but stays outside the arc centre", () => {
    const sharp = plateSideX(160, 0);
    const round = plateSideX(160, 14);
    const arcCentre = (160 - 28) * C30;
    expect(round).toBeLessThan(sharp);
    expect(round).toBeGreaterThan(arcCentre);
    expect(round).toBeCloseTo(arcCentre + 14 * Math.SQRT2 * C30, 9);
  });
});

describe("separation", () => {
  it("is 0 through the compressed hold and 1 from 0.55", () => {
    expect(separation(0)).toBe(0);
    expect(separation(0.15)).toBe(0);
    expect(separation(0.55)).toBeCloseTo(1, 4);
    expect(separation(1)).toBe(1);
  });

  it("eases out: more than half way at the midpoint of the window", () => {
    expect(separation(0.35)).toBeGreaterThan(0.6);
    expect(separation(0.35)).toBeLessThan(1);
  });
});

describe("plateOffsets", () => {
  it("returns one offset per plate, centred on 0", () => {
    const o = plateOffsets(0.4, 6, 18, 96);
    expect(o).toHaveLength(6);
    expect(o.reduce((s, v) => s + v, 0)).toBeCloseTo(0, 9);
  });

  it("holds the compressed gap until p = 0.15", () => {
    for (const p of [0, 0.05, 0.15]) {
      const o = plateOffsets(p, 6, 18, 96);
      expect(o[0]).toBeCloseTo(-45, 9);
      expect(o[1] - o[0]).toBeCloseTo(18, 9);
      expect(o[5]).toBeCloseTo(45, 9);
    }
  });

  it("reaches the expanded gap at p = 0.55 and holds it", () => {
    for (const p of [0.55, 0.8, 1]) {
      const o = plateOffsets(p, 6, 18, 96);
      expect(o[1] - o[0]).toBeCloseTo(96, 2);
      expect(o[5] - o[0]).toBeCloseTo(480, 1);
    }
  });

  it("orders plates top to bottom and spaces them evenly while separating", () => {
    const o = plateOffsets(0.3, 6, 18, 96);
    const gaps = o.slice(1).map((v, i) => v - o[i]);
    for (const g of gaps) {
      expect(g).toBeGreaterThan(18);
      expect(g).toBeLessThan(96);
      expect(g).toBeCloseTo(gaps[0], 9);
    }
  });

  it("clamps p outside 0..1", () => {
    expect(plateOffsets(-1, 3, 10, 50)).toEqual(plateOffsets(0, 3, 10, 50));
    expect(plateOffsets(2, 3, 10, 50)).toEqual(plateOffsets(1, 3, 10, 50));
  });
});

describe("calloutVisibility", () => {
  const N = 6;
  it("is 0 for every callout before 0.35 and 1 for every callout from 0.75", () => {
    for (let i = 0; i < N; i++) {
      expect(calloutVisibility(0.34, i, N)).toBe(0);
      expect(calloutVisibility(0.75, i, N)).toBe(1);
      expect(calloutVisibility(1, i, N)).toBe(1);
    }
  });

  it("starts the first callout at 0.35 and finishes the last at 0.75", () => {
    expect(calloutVisibility(0.36, 0, N)).toBeGreaterThan(0);
    expect(calloutVisibility(0.36, N - 1, N)).toBe(0);
    expect(calloutVisibility(0.74, N - 1, N)).toBeGreaterThan(0);
    expect(calloutVisibility(0.74, N - 1, N)).toBeLessThan(1);
  });

  it("appears one by one, top to bottom", () => {
    for (let p = 0.35; p <= 0.75; p += 0.01) {
      for (let i = 0; i < N - 1; i++) {
        expect(calloutVisibility(p, i, N)).toBeGreaterThanOrEqual(calloutVisibility(p, i + 1, N));
      }
    }
    // Staggered: when the first is fully shown, the last has not begun.
    const firstDone = [...Array(400)].map((_, k) => 0.35 + k * 0.001).find((p) => calloutVisibility(p, 0, N) === 1)!;
    expect(calloutVisibility(firstDone, N - 1, N)).toBe(0);
  });

  it("is monotonic in p", () => {
    for (let i = 0; i < N; i++) {
      let prev = 0;
      for (let p = 0; p <= 1; p += 0.005) {
        const v = calloutVisibility(p, i, N);
        expect(v).toBeGreaterThanOrEqual(prev);
        prev = v;
      }
    }
  });

  it("handles a single callout as the whole window", () => {
    expect(calloutVisibility(0.55, 0, 1)).toBeCloseTo(0.5, 9);
  });
});

describe("drawingOpacity", () => {
  it("is 0 while compressed and 1 once separated", () => {
    for (let i = 0; i < 6; i++) {
      expect(drawingOpacity(0.1, i, 6)).toBe(0);
      expect(drawingOpacity(0.55, i, 6)).toBe(1);
      expect(drawingOpacity(1, i, 6)).toBe(1);
    }
  });

  it("fades in top plate first", () => {
    const p = 0.25;
    expect(drawingOpacity(p, 0, 6)).toBeGreaterThan(0);
    for (let i = 0; i < 5; i++) {
      expect(drawingOpacity(p, i, 6)).toBeGreaterThanOrEqual(drawingOpacity(p, i + 1, 6));
    }
  });
});
