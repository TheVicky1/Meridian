import { describe, expect, it } from "vitest";
import {
  buildTracePath,
  dateToX,
  lengthAtX,
  leaderPath,
  parsePath,
  polylineLength,
  traceGeometry,
  yAtX,
  type Incident,
} from "./seismo";

const INCIDENTS: Incident[] = [
  { date: "2023-07", severity: 0.62 },
  { date: "2025-04", severity: 0.48 },
  { date: "2025-08", severity: 0.56 },
  { date: "2026-03", severity: 1 },
];

describe("dateToX", () => {
  // Domain: start of Jul 2023 to end of Apr 2026 = 34 calendar months.
  it("puts the start of the first month at 0 and the end of the last month at width", () => {
    expect(dateToX("2023-07-01", 340)).toBe(0);
    expect(dateToX("2026-05-01", 340)).toBe(340);
  });

  it("places a bare month at its middle", () => {
    expect(dateToX("2023-07", 340)).toBeCloseTo(5, 6);
    expect(dateToX("2026-04", 340)).toBeCloseTo(335, 6);
  });

  it("is a real calendar position (years tick at Jan 1)", () => {
    expect(dateToX("2024-01-01", 340)).toBeCloseTo(60, 6); // 6 months in
    expect(dateToX("2025-01-01", 340)).toBeCloseTo(180, 6);
    expect(dateToX("2026-01-01", 340)).toBeCloseTo(300, 6);
  });

  it("uses day-of-month within the month", () => {
    // 16 Jul 2023: 15 of 31 days into month 0.
    expect(dateToX("2023-07-16", 340)).toBeCloseTo((15 / 31) * 10, 6);
  });

  it("accepts a custom domain", () => {
    expect(dateToX("2024-07", 120, "2024-01", "2024-12")).toBeCloseTo(65, 6);
  });

  it("is monotonic in date", () => {
    const xs = INCIDENTS.map((i) => dateToX(i.date, 1000));
    for (let k = 1; k < xs.length; k++) expect(xs[k]).toBeGreaterThan(xs[k - 1]);
  });
});

describe("buildTracePath / traceGeometry", () => {
  const W = 1200;
  const H = 200;
  const mid = H / 2;

  it("is a polyline from x=0 to x=width", () => {
    const d = buildTracePath(INCIDENTS, W, H);
    expect(d.startsWith("M0,")).toBe(true);
    expect(d).not.toMatch(/[CQSA]/);
    const pts = parsePath(d);
    expect(pts[0].x).toBe(0);
    expect(pts[pts.length - 1].x).toBeCloseTo(W, 1);
  });

  it("is deterministic", () => {
    expect(buildTracePath(INCIDENTS, W, H)).toBe(buildTracePath(INCIDENTS, W, H));
  });

  it("has strictly increasing x (draws left to right)", () => {
    const pts = traceGeometry(INCIDENTS, W, H).points;
    for (let k = 1; k < pts.length; k++) expect(pts[k].x).toBeGreaterThan(pts[k - 1].x);
  });

  it("keeps a calm, low-amplitude baseline away from incidents", () => {
    const pts = traceGeometry(INCIDENTS, W, H).points;
    const xs = INCIDENTS.map((i) => dateToX(i.date, W));
    const calm = pts.filter((p) => xs.every((x) => Math.abs(p.x - x) > 40));
    expect(calm.length).toBeGreaterThan(100);
    const dev = calm.map((p) => Math.abs(p.y - mid));
    expect(Math.max(...dev)).toBeLessThanOrEqual(2.5);
    expect(Math.max(...dev)).toBeGreaterThan(0.3); // it does wiggle
  });

  it("makes a sharp excursion at each incident, scaled by severity", () => {
    const { points, excursions } = traceGeometry(INCIDENTS, W, H);
    expect(excursions).toHaveLength(4);
    const peaks = INCIDENTS.map((inc) => {
      const x = dateToX(inc.date, W);
      const near = points.filter((p) => Math.abs(p.x - x) <= 30);
      return Math.max(...near.map((p) => Math.abs(p.y - mid)));
    });
    // Everything well above the calm wiggle.
    peaks.forEach((a) => expect(a).toBeGreaterThan(20));
    // Mar 2026 is the largest.
    expect(peaks[3]).toBe(Math.max(...peaks));
    // Proportional to severity (within rounding).
    peaks.forEach((a, k) => expect(a / peaks[3]).toBeCloseTo(INCIDENTS[k].severity, 1));
  });

  it("reports each excursion's peak point at the incident x", () => {
    const { excursions } = traceGeometry(INCIDENTS, W, H);
    excursions.forEach((e, k) => {
      expect(e.x).toBeCloseTo(dateToX(INCIDENTS[k].date, W), 6);
      expect(e.y).toBeLessThan(mid); // peak deflects upward
    });
  });

  it("stays inside the box", () => {
    for (const w of [320, 700, 1256]) {
      const pts = traceGeometry(INCIDENTS, w, H).points;
      pts.forEach((p) => {
        expect(p.x).toBeGreaterThanOrEqual(0);
        expect(p.x).toBeLessThanOrEqual(w);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(H);
      });
    }
  });

  it("works with no incidents (pure baseline)", () => {
    const { points, excursions } = traceGeometry([], 400, 100);
    expect(excursions).toHaveLength(0);
    points.forEach((p) => expect(Math.abs(p.y - 50)).toBeLessThanOrEqual(2.5));
  });
});

describe("polylineLength / lengthAtX", () => {
  const pts = [
    { x: 0, y: 0 },
    { x: 3, y: 4 },
    { x: 6, y: 0 },
    { x: 16, y: 0 },
  ];

  it("sums segment lengths", () => {
    expect(polylineLength(pts)).toBe(20);
  });

  it("returns the arc length up to a given x", () => {
    expect(lengthAtX(pts, 0)).toBe(0);
    expect(lengthAtX(pts, 3)).toBe(5);
    expect(lengthAtX(pts, 1.5)).toBeCloseTo(2.5, 6);
    expect(lengthAtX(pts, 11)).toBe(15);
  });

  it("reaches the full length at the last point of a real trace", () => {
    const { points } = traceGeometry(INCIDENTS, 1256, 200);
    const last = points[points.length - 1];
    expect(lengthAtX(points, last.x)).toBe(polylineLength(points));
  });

  it("clamps outside the x range", () => {
    expect(lengthAtX(pts, -5)).toBe(0);
    expect(lengthAtX(pts, 99)).toBe(20);
  });
});

describe("leaderPath", () => {
  it("drops, runs across at the elbow, then drops to the column", () => {
    expect(leaderPath(794, 320, 28, 72)).toBe("M794,0V28H320V72");
  });

  it("is a straight drop when the column is under the marker", () => {
    expect(leaderPath(40, 40, 28, 72)).toBe("M40,0V72");
  });
});

describe("yAtX", () => {
  const pts = [
    { x: 0, y: 10 },
    { x: 10, y: 30 },
    { x: 20, y: 30 },
  ];

  it("interpolates y along segments and clamps outside range", () => {
    expect(yAtX(pts, -5)).toBe(10);
    expect(yAtX(pts, 5)).toBe(20);
    expect(yAtX(pts, 15)).toBe(30);
    expect(yAtX(pts, 99)).toBe(30);
  });
});
