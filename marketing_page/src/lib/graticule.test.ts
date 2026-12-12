import { describe, expect, it } from "vitest";
import {
  DEFAULT_PARALLELS,
  gaussianNoiseHome,
  mulberry32,
  project,
  rotate,
  sampleGraticule,
  toCartesian,
} from "./graticule";

const len = (p: { x: number; y: number; z: number }) =>
  Math.hypot(p.x, p.y, p.z);

describe("mulberry32", () => {
  it("is deterministic for a seed and stays in [0,1)", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    for (let i = 0; i < 100; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("sampleGraticule", () => {
  const n = 7000;
  const pts = sampleGraticule(n, { rng: mulberry32(1) });

  it("defaults to 7 parallels from -67.5 to 67.5 in 22.5 steps", () => {
    expect(DEFAULT_PARALLELS).toEqual([-67.5, -45, -22.5, 0, 22.5, 45, 67.5]);
  });

  it("returns n points split ~85% meridians / ~15% parallels", () => {
    expect(pts).toHaveLength(n);
    const m = pts.filter((p) => p.kind === "meridian").length;
    expect(m).toBe(Math.round(n * 0.85));
    expect(n - m).toBe(pts.filter((p) => p.kind === "parallel").length);
  });

  it("puts every meridian point exactly on its line's longitude (24 lines, 15deg apart)", () => {
    const lines = new Set<number>();
    for (const p of pts) {
      if (p.kind !== "meridian") continue;
      lines.add(p.lineIndex);
      expect(p.lon).toBe(p.lineIndex * 15);
      expect(Math.abs(p.lat)).toBeLessThanOrEqual(90);
    }
    expect([...lines].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 24 }, (_, i) => i),
    );
  });

  it("spreads meridian dots evenly across the 24 lines", () => {
    const counts = new Array(24).fill(0);
    for (const p of pts) if (p.kind === "meridian") counts[p.lineIndex]++;
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it("keeps each parallel's latitude constant and uses all 7", () => {
    const lines = new Set<number>();
    for (const p of pts) {
      if (p.kind !== "parallel") continue;
      lines.add(p.lineIndex);
      expect(p.lat).toBe(DEFAULT_PARALLELS[p.lineIndex]);
      expect(p.lon).toBeGreaterThanOrEqual(0);
      expect(p.lon).toBeLessThan(360);
    }
    expect(lines.size).toBe(7);
  });

  it("gives longer parallels more dots (even dot spacing)", () => {
    const counts = new Array(7).fill(0);
    for (const p of pts) if (p.kind === "parallel") counts[p.lineIndex]++;
    expect(counts[3]).toBeGreaterThan(counts[0]); // equator > 67.5deg S
    expect(counts[3]).toBeGreaterThan(counts[6]);
  });

  it("honours custom options and is deterministic", () => {
    const a = sampleGraticule(100, {
      meridians: 12,
      parallels: [0],
      meridianShare: 0.5,
      rng: mulberry32(3),
    });
    const b = sampleGraticule(100, {
      meridians: 12,
      parallels: [0],
      meridianShare: 0.5,
      rng: mulberry32(3),
    });
    expect(a).toEqual(b);
    expect(a.filter((p) => p.kind === "meridian")).toHaveLength(50);
    for (const p of a) if (p.kind === "meridian") expect(p.lon).toBe(p.lineIndex * 30);
  });
});

describe("toCartesian", () => {
  it("maps lon/lat degrees onto the unit sphere (y up, z toward viewer)", () => {
    const front = toCartesian(0, 0);
    expect(front.x).toBeCloseTo(0);
    expect(front.y).toBeCloseTo(0);
    expect(front.z).toBeCloseTo(1);
    const north = toCartesian(123, 90);
    expect(north.y).toBeCloseTo(1);
    const east = toCartesian(90, 0);
    expect(east.x).toBeCloseTo(1);
    expect(len(toCartesian(37, -21))).toBeCloseTo(1);
  });
});

describe("rotate", () => {
  it("preserves length", () => {
    const rng = mulberry32(9);
    for (let i = 0; i < 50; i++) {
      const p = toCartesian(rng() * 360, rng() * 180 - 90);
      const r = rotate(p, rng() * 7, (23.4 * Math.PI) / 180, rng());
      expect(len(r)).toBeCloseTo(1, 6);
    }
  });

  it("tips the north pole toward the viewer by the axial tilt (default 23.4deg), staying on the observer's meridian (x = 0)", () => {
    const pole = rotate({ x: 0, y: 1, z: 0 }, 1.234);
    const angle = Math.acos(pole.y);
    expect((angle * 180) / Math.PI).toBeCloseTo(23.4, 5);
    expect(pole.x).toBeCloseTo(0);
    expect(pole.z).toBeGreaterThan(0);
  });

  it("a meridian at transit (lon + spin = 0) projects onto the vertical line x = 0", () => {
    for (const lat of [-60, -20, 0, 30, 75]) {
      const r = rotate(toCartesian(-40, lat), (40 * Math.PI) / 180);
      expect(r.x).toBeCloseTo(0, 6);
    }
  });

  it("optionally leans the axis sideways in the screen plane", () => {
    const pole = rotate({ x: 0, y: 1, z: 0 }, 0, 0, (10 * Math.PI) / 180);
    expect(pole.x).toBeCloseTo(Math.sin((10 * Math.PI) / 180));
    expect(pole.z).toBeCloseTo(0);
  });

  it("spins about the axis: spin of pi/2 moves lon 0 to lon 90 (untilted)", () => {
    const r = rotate(toCartesian(0, 0), Math.PI / 2, 0);
    expect(r.x).toBeCloseTo(1);
    expect(r.z).toBeCloseTo(0);
  });

  it("writes into `out` without allocating a new object", () => {
    const out = { x: 0, y: 0, z: 0 };
    const r = rotate({ x: 0, y: 0, z: 1 }, 0, 0, 0, out);
    expect(r).toBe(out);
    expect(out.z).toBeCloseTo(1);
  });
});

describe("project", () => {
  it("projects the front point to the centre with depth 1", () => {
    const p = project({ x: 0, y: 0, z: 1 }, 500, 400, 300, 4);
    expect(p.x).toBeCloseTo(500);
    expect(p.y).toBeCloseTo(400);
    expect(p.depth).toBe(1);
  });

  it("puts the back point at depth 0 and keeps depth in [0,1]", () => {
    expect(project({ x: 0, y: 0, z: -1 }, 0, 0, 1, 4).depth).toBe(0);
    expect(project({ x: 0, y: 0, z: -3 }, 0, 0, 1, 4).depth).toBe(0);
    expect(project({ x: 0, y: 0, z: 3 }, 0, 0, 1, 4).depth).toBe(1);
  });

  it("flips y for screen space and enlarges nearer points (perspective)", () => {
    const up = project({ x: 0, y: 1, z: 0 }, 0, 0, 100, 4);
    expect(up.y).toBeCloseTo(-100);
    const nearX = project({ x: 1, y: 0, z: 0.5 }, 0, 0, 100, 4).x;
    const farX = project({ x: 1, y: 0, z: -0.5 }, 0, 0, 100, 4).x;
    expect(nearX).toBeGreaterThan(farX);
  });
});

describe("gaussianNoiseHome", () => {
  it("has ~zero mean and ~sigma spread per axis", () => {
    const rng = mulberry32(5);
    let sx = 0;
    let sxx = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      const p = gaussianNoiseHome(rng, 0.42);
      expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
      sx += p.x;
      sxx += p.x * p.x;
    }
    expect(sx / n).toBeCloseTo(0, 1);
    expect(Math.sqrt(sxx / n)).toBeCloseTo(0.42, 1);
  });
});
