import { describe, expect, it } from "vitest";
import {
  PATH_TIMING,
  PROVIDERS,
  copyValue,
  mainPackets,
  splitChanged,
  teePackets,
} from "./integrate";

describe("PROVIDERS", () => {
  it("lists OpenAI, Anthropic, Gemini with the SPEC proxy URLs", () => {
    expect(PROVIDERS.map((p) => p.label)).toEqual(["OpenAI", "Anthropic", "Gemini"]);
    expect(PROVIDERS.map((p) => p.envVar)).toEqual([
      "OPENAI_BASE_URL",
      "ANTHROPIC_BASE_URL",
      "GEMINI_BASE_URL",
    ]);
    expect(PROVIDERS.map((p) => p.to)).toEqual([
      "https://proxy.meridian.dev/a/ag_9f2a/openai/v1",
      "https://proxy.meridian.dev/a/ag_9f2a/anthropic/v1",
      "https://proxy.meridian.dev/a/ag_9f2a/gemini/v1beta",
    ]);
    expect(PROVIDERS[0].from).toBe("https://api.openai.com/v1");
  });
});

describe("splitChanged", () => {
  it("isolates the changed middle between whole URL segments", () => {
    expect(splitChanged("https://api.openai.com/v1", "https://proxy.meridian.dev/a/ag_9f2a/openai/v1")).toEqual({
      head: "https://",
      changed: "proxy.meridian.dev/a/ag_9f2a/openai",
      tail: "/v1",
    });
  });

  it("keeps the version segment whole for Gemini", () => {
    const g = PROVIDERS[2];
    expect(splitChanged(g.from, g.to)).toEqual({
      head: "https://",
      changed: "proxy.meridian.dev/a/ag_9f2a/gemini",
      tail: "/v1beta",
    });
  });

  it("does not split inside a segment that merely shares letters", () => {
    expect(splitChanged("https://a.example/v1", "https://ab.example/v1")).toEqual({
      head: "https://",
      changed: "ab.example",
      tail: "/v1",
    });
  });

  it("re-joins to the new URL", () => {
    for (const p of PROVIDERS) {
      const s = splitChanged(p.from, p.to);
      expect(s.head + s.changed + s.tail).toBe(p.to);
    }
  });
});

describe("copyValue", () => {
  it("is the + line without its marker", () => {
    expect(copyValue(PROVIDERS[1])).toBe(
      "ANTHROPIC_BASE_URL=https://proxy.meridian.dev/a/ag_9f2a/anthropic/v1",
    );
  });
});

describe("mainPackets", () => {
  const { period, travel } = PATH_TIMING;

  it("returns only packets on the line, evenly spaced by period/travel", () => {
    const ps = mainPackets(10);
    expect(ps.length).toBeGreaterThan(1);
    for (const p of ps) {
      expect(p.u).toBeGreaterThanOrEqual(0);
      expect(p.u).toBeLessThanOrEqual(1);
      expect(p.alpha).toBeGreaterThanOrEqual(0);
      expect(p.alpha).toBeLessThanOrEqual(1);
    }
    const us = ps.map((p) => p.u).sort((a, b) => a - b);
    for (let i = 1; i < us.length; i++) expect(us[i] - us[i - 1]).toBeCloseTo(period / travel, 6);
  });

  it("never exceeds the pool size", () => {
    for (let t = 0; t < 30; t += 0.07) {
      expect(mainPackets(t).length).toBeLessThanOrEqual(PATH_TIMING.pool);
    }
  });

  it("is full opacity at the proxy", () => {
    // Packet 0 crosses the proxy (u = 0.5) at travel / 2.
    const p = mainPackets(travel / 2).find((q) => q.id === 0);
    expect(p?.u).toBeCloseTo(0.5, 6);
    expect(p?.alpha).toBe(1);
  });
});

describe("teePackets", () => {
  const { travel, teeTravel } = PATH_TIMING;

  it("peels off only after its request has passed the proxy (async)", () => {
    // At the instant packet 0 reaches the proxy, its copy has not started.
    expect(teePackets(travel / 2).find((q) => q.id === 0)).toBeUndefined();
  });

  it("each copy starts at the proxy and arrives at the recorder", () => {
    let seen = false;
    for (let t = travel / 2; t < travel / 2 + 1 + teeTravel; t += 0.01) {
      const q = teePackets(t).find((x) => x.id === 0);
      if (q) {
        seen = true;
        expect(q.v).toBeGreaterThanOrEqual(0);
        expect(q.v).toBeLessThanOrEqual(1);
      }
    }
    expect(seen).toBe(true);
  });

  it("uses varied delays, so copies are not lockstep with requests", () => {
    const starts = [0, 1, 2, 3].map((id) => {
      let t = 0;
      while (!teePackets(t).some((q) => q.id === id)) t += 0.005;
      return t - id * PATH_TIMING.period;
    });
    expect(new Set(starts.map((s) => s.toFixed(2))).size).toBeGreaterThan(1);
  });

  it("never exceeds the pool size", () => {
    for (let t = 0; t < 30; t += 0.07) {
      expect(teePackets(t).length).toBeLessThanOrEqual(PATH_TIMING.pool);
    }
  });
});
