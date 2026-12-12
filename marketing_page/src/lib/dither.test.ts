import { describe, expect, it } from "vitest";
import { bayer8, ditherToDots, formatDms, formatUtc, greenwichLabel, greyscaleInPlace } from "./dither";

/** A solid w×h RGBA image (ImageData-shaped, no DOM needed). */
function solid(w: number, h: number, [r, g, b, a]: [number, number, number, number]) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([r, g, b, a], i * 4);
  return { data, width: w, height: h };
}

describe("bayer8", () => {
  it("is an 8×8 matrix holding 0..63 exactly once", () => {
    const m = bayer8();
    expect(m).toHaveLength(64);
    expect([...m].sort((a, b) => a - b)).toEqual(Array.from({ length: 64 }, (_, i) => i));
  });

  it("matches the standard recursive Bayer ordering", () => {
    const m = bayer8();
    expect([...m.slice(0, 8)]).toEqual([0, 32, 8, 40, 2, 34, 10, 42]);
    expect([...m.slice(8, 16)]).toEqual([48, 16, 56, 24, 50, 18, 58, 26]);
    expect(m[63]).toBe(21);
  });
});

describe("ditherToDots", () => {
  it("places a dot at the centre of every cell of a white image", () => {
    const d = ditherToDots(solid(8, 8, [255, 255, 255, 255]), 4);
    expect(d.count).toBe(4);
    const pts = Array.from({ length: d.count }, (_, i) => [d.x[i], d.y[i]]);
    expect(pts).toEqual([
      [2, 2],
      [6, 2],
      [2, 6],
      [6, 6],
    ]);
    expect(d.lum[0]).toBeCloseTo(1, 5);
  });

  it("places no dots on black or fully transparent images", () => {
    expect(ditherToDots(solid(16, 16, [0, 0, 0, 255]), 4).count).toBe(0);
    expect(ditherToDots(solid(16, 16, [255, 255, 255, 0]), 4).count).toBe(0);
  });

  it("turns 50% grey into exactly half the cells of each 8×8 tile", () => {
    // 32×32 px with cell 1 → four full Bayer tiles.
    const d = ditherToDots(solid(32, 32, [128, 128, 128, 255]), 1);
    expect(d.count).toBe(512);
  });

  it("density follows brightness", () => {
    const dim = ditherToDots(solid(64, 64, [40, 40, 40, 255]), 2).count;
    const mid = ditherToDots(solid(64, 64, [120, 120, 120, 255]), 2).count;
    const hi = ditherToDots(solid(64, 64, [220, 220, 220, 255]), 2).count;
    expect(dim).toBeLessThan(mid);
    expect(mid).toBeLessThan(hi);
  });

  it("averages each cell and ignores partial cells at the edges", () => {
    // 10×4 with cell 4 → 2 full cells; left cell white, right cell black.
    const img = solid(10, 4, [0, 0, 0, 255]);
    for (let y = 0; y < 4; y++)
      for (let x = 0; x < 4; x++) img.data.set([255, 255, 255, 255], (y * 10 + x) * 4);
    const d = ditherToDots(img, 4);
    expect(d.count).toBe(1);
    expect([d.x[0], d.y[0]]).toEqual([2, 2]);
  });

  it("flags signal-yellow cells and not grey or skin-like ones", () => {
    expect(ditherToDots(solid(4, 4, [245, 230, 20, 255]), 4).signal[0]).toBe(1);
    expect(ditherToDots(solid(4, 4, [240, 240, 240, 255]), 4).signal[0]).toBe(0);
    expect(ditherToDots(solid(4, 4, [220, 170, 140, 255]), 4).signal[0]).toBe(0);
  });

  it("accepts a custom threshold matrix", () => {
    // A 1×1 matrix is a plain 50% threshold.
    expect(ditherToDots(solid(8, 8, [140, 140, 140, 255]), 4, [0]).count).toBe(4);
    expect(ditherToDots(solid(8, 8, [120, 120, 120, 255]), 4, [0]).count).toBe(0);
  });
});

describe("formatUtc", () => {
  it("formats UTC wall time as HH:MM:SS", () => {
    expect(formatUtc(new Date(Date.UTC(2026, 0, 1, 14, 15, 25)))).toBe("14:15:25");
    expect(formatUtc(new Date(Date.UTC(2026, 0, 1, 3, 4, 5)))).toBe("03:04:05");
  });
});

describe("degrees, minutes, seconds", () => {
  it("labels the Greenwich meridian", () => {
    expect(greenwichLabel()).toBe("0° 00′ 00″");
  });
  it("formats any longitude magnitude", () => {
    expect(formatDms(1.5)).toBe("1° 30′ 00″");
    expect(formatDms(-73.9857)).toBe("73° 59′ 09″");
  });
});

describe("greyscaleInPlace", () => {
  it("sets r, g and b to the pixel's luma and keeps alpha", () => {
    const px = new Uint8ClampedArray([255, 0, 0, 200, 0, 255, 0, 255, 10, 20, 30, 0]);
    greyscaleInPlace(px);
    // Rec. 601 luma: 0.299 R + 0.587 G + 0.114 B.
    expect(Array.from(px.slice(0, 4))).toEqual([76, 76, 76, 200]);
    expect(Array.from(px.slice(4, 8))).toEqual([150, 150, 150, 255]);
    expect(Array.from(px.slice(8, 12))).toEqual([18, 18, 18, 0]);
  });

  it("leaves nothing that the dither would read as signal yellow", () => {
    const px = new Uint8ClampedArray([245, 230, 20, 255]);
    greyscaleInPlace(px);
    expect(px[0]).toBe(px[1]);
    expect(px[1]).toBe(px[2]);
  });
});
