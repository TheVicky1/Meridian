import { describe, expect, it } from "vitest";
import { handAngles, statementProgress, wordLevel } from "./close";

const TAU = Math.PI * 2;
const at = (h: number, m: number, s: number) => new Date(Date.UTC(2026, 0, 1, h, m, s));

describe("handAngles", () => {
  it("is all zero at midnight UTC", () => {
    expect(handAngles(at(0, 0, 0))).toEqual({ hour: 0, minute: 0, second: 0 });
  });
  it("reads UTC, clockwise from twelve", () => {
    const a = handAngles(at(15, 0, 0));
    expect(a.hour).toBeCloseTo(TAU / 4, 9);
    const b = handAngles(at(14, 15, 30));
    expect(b.second).toBeCloseTo(Math.PI, 9);
    expect(b.minute).toBeCloseTo((15.5 / 60) * TAU, 9);
    expect(b.hour).toBeCloseTo(((2 + 15.5 / 60) / 12) * TAU, 9);
  });
  it("ticks the seconds hand in whole seconds", () => {
    const d = new Date(Date.UTC(2026, 0, 1, 0, 0, 10, 900));
    expect(handAngles(d).second).toBeCloseTo((10 / 60) * TAU, 9);
  });
});

describe("statementProgress", () => {
  it("is 0 before the statement rises to 90% of the viewport", () => {
    expect(statementProgress(950, 1000)).toBe(0);
    expect(statementProgress(900, 1000)).toBe(0);
  });
  it("is 1 once it reaches 40% of the viewport", () => {
    expect(statementProgress(400, 1000)).toBe(1);
    expect(statementProgress(-200, 1000)).toBe(1);
  });
  it("is linear between", () => {
    expect(statementProgress(650, 1000)).toBeCloseTo(0.5, 9);
  });
});

describe("wordLevel", () => {
  it("lights words one by one", () => {
    expect(wordLevel(0, 0, 4)).toBe(0);
    expect(wordLevel(0.125, 0, 4)).toBeCloseTo(0.5, 9);
    expect(wordLevel(0.25, 0, 4)).toBe(1);
    expect(wordLevel(0.25, 1, 4)).toBe(0);
    expect(wordLevel(1, 3, 4)).toBe(1);
  });
});
