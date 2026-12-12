import { describe, expect, it } from "vitest";
import { computeRuler, sectionName, type RulerSection } from "./ruler";

// Page: 4000px tall, 1000px viewport -> scroll range 0..3000.
// Viewport centre runs 500..3500 as scrollY runs 0..3000.
const VH = 1000;
const DOC = 4000;
const sections: RulerSection[] = [
  { id: "record", name: "Record", top: 0, height: 1000 },
  { id: "thesis", name: "Thesis", top: 1000, height: 1000 },
  { id: "evidence", name: "Evidence", top: 2000, height: 1000 },
  { id: "close", name: "Close", top: 3000, height: 1000 },
];

const at = (scrollY: number, list = sections) =>
  computeRuler({ sections: list, docHeight: DOC, viewportHeight: VH, scrollY });

describe("computeRuler progress", () => {
  it("is 0 at the top, 1 at the bottom, linear between", () => {
    expect(at(0).progress).toBe(0);
    expect(at(1500).progress).toBe(0.5);
    expect(at(3000).progress).toBe(1);
  });

  it("clamps overscroll (rubber-banding) to 0..1", () => {
    expect(at(-120).progress).toBe(0);
    expect(at(3400).progress).toBe(1);
  });

  it("is 0 when the page is not scrollable", () => {
    const r = computeRuler({ sections, docHeight: 800, viewportHeight: 1000, scrollY: 0 });
    expect(r.progress).toBe(0);
  });
});

describe("computeRuler ticks", () => {
  it("places each section start where the yellow tick sits when the viewport centre reaches it", () => {
    const { ticks } = at(0);
    expect(ticks.map((t) => t.id)).toEqual(["record", "thesis", "evidence", "close"]);
    // (top - vh/2) / (doc - vh), clamped to 0..1
    expect(ticks.map((t) => t.start)).toEqual([0, 0.5 / 3, 1.5 / 3, 2.5 / 3]);
    expect(ticks.map((t) => t.end)).toEqual([0.5 / 3, 1.5 / 3, 2.5 / 3, 1]);
    expect(ticks[1].name).toBe("Thesis");
  });

  it("is stable regardless of scroll position", () => {
    expect(at(2222).ticks).toEqual(at(0).ticks);
  });

  it("returns no ticks and no active section for an empty list", () => {
    const r = at(1200, []);
    expect(r.ticks).toEqual([]);
    expect(r.active).toBe(-1);
    expect(r.progress).toBe(0.4);
  });
});

describe("computeRuler active section", () => {
  it("is the first section at the top of the page", () => {
    expect(at(0).active).toBe(0);
  });

  it("is the last section at the bottom of the page", () => {
    expect(at(3000).active).toBe(3);
  });

  it("is the section containing the viewport centre", () => {
    expect(at(1200).active).toBe(1); // centre 1700
    expect(at(2100).active).toBe(2); // centre 2600
  });

  it("switches exactly when the viewport centre crosses a section top", () => {
    expect(at(499).active).toBe(0); // centre 999
    expect(at(500).active).toBe(1); // centre 1000 = thesis top
  });

  it("agrees with the ticks: the yellow tick lies inside the active span", () => {
    for (let y = 0; y <= 3000; y += 37) {
      const r = at(y);
      const t = r.ticks[r.active];
      expect(r.progress).toBeGreaterThanOrEqual(t.start);
      expect(r.progress).toBeLessThanOrEqual(t.end);
    }
  });

  it("is -1 when the viewport centre is outside every section", () => {
    const gappy: RulerSection[] = [
      { id: "thesis", name: "Thesis", top: 1000, height: 500 },
    ];
    expect(at(0, gappy).active).toBe(-1); // centre 500, before
    expect(at(1100, gappy).active).toBe(-1); // centre 1600, after
    expect(at(700, gappy).active).toBe(0); // centre 1200, inside
  });
});

describe("sectionName", () => {
  it("maps section ids to their short ruler names", () => {
    expect(sectionName("record")).toBe("Record");
    expect(sectionName("figure")).toBe("Figure 1");
    expect(sectionName("pricing")).toBe("Pricing");
    expect(sectionName("close")).toBe("Close");
  });

  it("returns null for unknown ids", () => {
    expect(sectionName("main")).toBeNull();
  });
});

