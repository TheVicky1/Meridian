import { describe, expect, it } from "vitest";
import { REPLIES, pickOther, scrambleFrame } from "./scramble";

/** Deterministic rng (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FROM = "Fixed the token expiry check in auth.py and added a test.";
const TO = "The bug was in session validation — patched and verified.";

describe("scrambleFrame endpoints", () => {
  it("equals `from` at t=0 and `to` at t=1", () => {
    const rng = seeded(1);
    expect(scrambleFrame(FROM, TO, 0, rng)).toBe(FROM);
    expect(scrambleFrame(FROM, TO, 1, rng)).toBe(TO);
  });

  it("clamps t outside 0..1", () => {
    const rng = seeded(2);
    expect(scrambleFrame(FROM, TO, -0.5, rng)).toBe(FROM);
    expect(scrambleFrame(FROM, TO, 1.7, rng)).toBe(TO);
  });

  it("handles a shorter and a longer target", () => {
    const rng = seeded(3);
    expect(scrambleFrame("abcdef ghij", "xy", 1, rng)).toBe("xy");
    expect(scrambleFrame("xy", "abcdef ghij", 1, rng)).toBe("abcdef ghij");
    expect(scrambleFrame("xy", "abcdef ghij", 0, rng)).toBe("xy");
    expect(scrambleFrame("", "", 0.5, rng)).toBe("");
  });
});

describe("scrambleFrame midway", () => {
  it("resolves characters left to right", () => {
    const rng = seeded(4);
    let resolvedBefore = 0;
    for (let k = 0; k <= 20; k++) {
      const frame = scrambleFrame(FROM, TO, k / 20, rng);
      let resolved = 0;
      while (resolved < TO.length && frame[resolved] === TO[resolved]) resolved++;
      expect(resolved).toBeGreaterThanOrEqual(resolvedBefore);
      resolvedBefore = resolved;
    }
    expect(resolvedBefore).toBe(TO.length);
  });

  it("is neither `from` nor `to` in the middle, and keeps the tail of `from`", () => {
    const rng = seeded(5);
    const frame = scrambleFrame(FROM, TO, 0.4, rng);
    expect(frame).not.toBe(FROM);
    expect(frame).not.toBe(TO);
    expect(frame.startsWith(TO.slice(0, 10))).toBe(true);
    expect(frame.endsWith(FROM.slice(-10))).toBe(true);
  });

  it("preserves spaces of the target in the scrambling band", () => {
    const from = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const to = "bb bb bb bb bb bb bb bb bb bbb";
    for (let k = 1; k < 10; k++) {
      const frame = scrambleFrame(from, to, k / 10, seeded(k));
      for (let i = 0; i < to.length; i++) {
        if (to[i] === " " && frame[i] !== "a") expect(frame[i]).toBe(" ");
      }
      // Scrambled glyphs are never spaces where the target has a letter.
      for (let i = 0; i < to.length; i++) {
        if (to[i] !== " ") expect(frame[i]).not.toBe(" ");
      }
    }
  });

  it("is deterministic for a given rng sequence", () => {
    expect(scrambleFrame(FROM, TO, 0.5, seeded(9))).toBe(scrambleFrame(FROM, TO, 0.5, seeded(9)));
  });
});

describe("REPLIES", () => {
  it("has at least 10 distinct replies of at most 70 characters", () => {
    expect(REPLIES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(REPLIES).size).toBe(REPLIES.length);
    for (const r of REPLIES) {
      expect(r.length).toBeGreaterThan(0);
      expect(r.length).toBeLessThanOrEqual(70);
    }
  });
});

describe("pickOther", () => {
  it("never returns an excluded index", () => {
    const rng = seeded(11);
    for (let k = 0; k < 500; k++) {
      const exclude = [k % 10, (k + 3) % 10, (k + 7) % 10];
      const i = pickOther(10, exclude, rng);
      expect(i).toBeGreaterThanOrEqual(0);
      expect(i).toBeLessThan(10);
      expect(exclude).not.toContain(i);
    }
  });

  it("returns -1 when everything is excluded", () => {
    expect(pickOther(2, [0, 1], seeded(1))).toBe(-1);
  });
});
