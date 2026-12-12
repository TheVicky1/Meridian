import { describe, expect, it } from "vitest";
import {
  FIRST_ROW_AT,
  KIND_HEIGHT,
  LANES,
  MIN_IDLE_SLOTS,
  PERIOD,
  ROW_INTERVAL,
  ROW_LAG,
  ROW_TEMPLATES,
  SLOTS,
  SLOTS_PER_SECOND,
  SPEED,
  TICK_PITCH,
  anchorSlot,
  buildSchedule,
  formatClock,
  latestRow,
  rowClock,
  rowTime,
  slotIndex,
  templateIndex,
} from "./monitor";

const mod = (a: number, n: number) => ((a % n) + n) % n;

describe("constants", () => {
  it("matches the spec: ~90px/s, 2px ticks with 4px gaps, rows every 2.4s, 0.6s lag", () => {
    expect(SPEED).toBe(90);
    expect(TICK_PITCH).toBe(6);
    expect(SLOTS_PER_SECOND).toBe(15);
    expect(ROW_INTERVAL).toBe(2.4);
    expect(ROW_LAG).toBe(0.6);
    expect(KIND_HEIGHT).toEqual([0, 10, 22, 15]); // idle, read, write, other
  });

  it("has a period that is a whole number of template cycles and slots", () => {
    const cycle = ROW_INTERVAL * ROW_TEMPLATES.length;
    expect(Math.abs(PERIOD / cycle - Math.round(PERIOD / cycle))).toBeLessThan(1e-9);
    expect(SLOTS).toBe(Math.round(PERIOD * SLOTS_PER_SECOND));
  });

  it("lists the six agent lanes in spec order", () => {
    expect(LANES).toEqual([
      "refund-bot-prod",
      "code-fixer-v2",
      "support-triage",
      "claims-intake",
      "sdr-outreach",
      "docs-agent",
    ]);
  });
});

describe("row templates", () => {
  it("cycle in spec order with spec copy and tone", () => {
    expect(ROW_TEMPLATES.map((r) => [r.title, r.meta, r.tone])).toEqual([
      ["Silent drift detected", "code-fixer-v2 · 99.2% · effort 91%", "drift"],
      ["Golden set replayed", "pass^5 · fidelity 96%", "pass"],
      ["Refund issued without order check", "refund-bot-prod · rule broken · paged", "drift"],
      ["Canary within noise floor", "support-triage · e-value 1.3", "pass"],
      ["Model retiring Jan 14", "gpt-4o · migration report started", "drift"],
      ["Circuit breaker tripped", "claims-intake · failover to backup route", "drift"],
    ]);
  });

  it("maps every row that names an agent to that agent's lane", () => {
    for (const r of ROW_TEMPLATES) {
      const named = LANES.findIndex((l) => r.meta.startsWith(l));
      if (named >= 0) expect(r.lane).toBe(named);
    }
  });

  it("templateIndex cycles through 0..5 for any integer, including negatives", () => {
    for (let k = -13; k < 20; k++) expect(templateIndex(k)).toBe(mod(k, 6));
  });
});

describe("cadence", () => {
  it("emits one row every 2.4s", () => {
    expect(rowTime(0)).toBeCloseTo(FIRST_ROW_AT, 9);
    for (let k = -5; k < 50; k++) expect(rowTime(k + 1) - rowTime(k)).toBeCloseTo(2.4, 9);
  });

  it("latestRow returns the newest row whose time has arrived", () => {
    for (let k = -5; k < 60; k++) {
      expect(latestRow(rowTime(k))).toBe(k);
      expect(latestRow(rowTime(k) + 2.39)).toBe(k);
      expect(latestRow(rowTime(k) - 1e-6)).toBe(k - 1);
    }
    expect(latestRow(0)).toBe(-1);
  });

  it("is stable against float error at exact row times", () => {
    for (let k = 0; k < 2000; k += 7) expect(latestRow(FIRST_ROW_AT + k * ROW_INTERVAL)).toBe(k);
  });
});

describe("clock", () => {
  it("advances 19–47s per row and is monotonic", () => {
    let prev = rowClock(-60);
    for (let k = -59; k < 600; k++) {
      const c = rowClock(k);
      const d = c - prev;
      expect(d).toBeGreaterThanOrEqual(19);
      expect(d).toBeLessThanOrEqual(47);
      expect(Number.isInteger(c)).toBe(true);
      prev = c;
    }
  });

  it("is not a constant step", () => {
    const steps = new Set<number>();
    for (let k = 1; k < 40; k++) steps.add(rowClock(k) - rowClock(k - 1));
    expect(steps.size).toBeGreaterThan(5);
  });

  it("formats as HH:MM:SS and wraps at midnight", () => {
    expect(formatClock(14 * 3600 + 5 * 60 + 9)).toBe("14:05:09");
    expect(formatClock(86400 + 61)).toBe("00:01:01");
    expect(formatClock(-1)).toBe("23:59:59");
    expect(formatClock(rowClock(0))).toMatch(/^\d\d:\d\d:\d\d$/);
  });
});

describe("schedule", () => {
  const s = buildSchedule();

  it("is deterministic for a seed and varies with it", () => {
    const again = buildSchedule();
    const other = buildSchedule(7);
    for (let l = 0; l < LANES.length; l++) {
      expect(Array.from(again.kind[l])).toEqual(Array.from(s.kind[l]));
      expect(Array.from(again.red[l])).toEqual(Array.from(s.red[l]));
    }
    expect(Array.from(other.kind[2])).not.toEqual(Array.from(s.kind[2]));
  });

  it("has one slot track per lane, kinds 0..3", () => {
    expect(s.kind).toHaveLength(6);
    for (const k of s.kind) {
      expect(k.length).toBe(SLOTS);
      for (const v of k) expect(v).toBeLessThanOrEqual(3);
    }
  });

  it("slotIndex maps a crossing time onto the periodic slot grid", () => {
    expect(slotIndex(0)).toBe(0);
    expect(slotIndex(1 / 15)).toBe(1);
    expect(slotIndex(PERIOD)).toBe(0);
    expect(slotIndex(-1 / 15)).toBe(SLOTS - 1);
  });

  it("starts a red session crossing the scanner 0.6s before each red row, in the named lane", () => {
    for (let k = -12; k < 60; k++) {
      const tpl = ROW_TEMPLATES[templateIndex(k)];
      if (tpl.tone !== "drift" || tpl.lane === null) continue;
      const a = anchorSlot(k);
      expect(a).toBe(slotIndex(rowTime(k) - ROW_LAG));
      const L = tpl.lane;
      expect(s.kind[L][a]).not.toBe(0);
      expect(s.red[L][a]).toBe(1);
      expect(s.kind[L][mod(a - 1, SLOTS)]).toBe(0); // the session begins exactly here
    }
  });

  it("starts a white session crossing 0.6s before each pass row", () => {
    for (let k = 0; k < 48; k++) {
      const tpl = ROW_TEMPLATES[templateIndex(k)];
      if (tpl.tone !== "pass" || tpl.lane === null) continue;
      const a = anchorSlot(k);
      expect(s.kind[tpl.lane][a]).not.toBe(0);
      expect(s.red[tpl.lane][a]).toBe(0);
      expect(s.kind[tpl.lane][mod(a - 1, SLOTS)]).toBe(0);
    }
  });

  it("paints red only on sessions that announce a red row in that lane", () => {
    for (let l = 0; l < LANES.length; l++) {
      const reds = s.sessions[l].filter((x) => x.red);
      const expected = [];
      for (let k = 0; k < PERIOD / ROW_INTERVAL; k++) {
        const tpl = ROW_TEMPLATES[templateIndex(k)];
        if (tpl.tone === "drift" && tpl.lane === l) expected.push(anchorSlot(k));
      }
      expect(reds.map((x) => x.start).sort((a, b) => a - b)).toEqual(expected.sort((a, b) => a - b));
      for (const r of reds) {
        for (let j = 0; j < r.length; j++) expect(s.red[l][(r.start + j) % SLOTS]).toBe(1);
      }
    }
  });

  it("separates sessions with idle gaps and keeps every lane busy", () => {
    for (let l = 0; l < LANES.length; l++) {
      const list = s.sessions[l];
      expect(list.length).toBeGreaterThan(12);
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        const b = list[(i + 1) % list.length];
        const gap = mod(b.start - (a.start + a.length), SLOTS);
        expect(gap).toBeGreaterThanOrEqual(MIN_IDLE_SLOTS);
        expect(a.length).toBeGreaterThanOrEqual(6);
      }
      const busy = s.kind[l].reduce((n, v) => n + (v ? 1 : 0), 0) / SLOTS;
      expect(busy).toBeGreaterThan(0.35);
      expect(busy).toBeLessThan(0.8);
    }
  });

  it("drifted sessions read less before they write (the thesis)", () => {
    let hReads = 0,
      hWrites = 0,
      dReads = 0,
      dWrites = 0;
    for (let l = 0; l < LANES.length; l++) {
      for (const x of s.sessions[l]) {
        for (let j = 0; j < x.length; j++) {
          const v = s.kind[l][(x.start + j) % SLOTS];
          if (x.red) {
            if (v === 1) dReads++;
            if (v === 2) dWrites++;
          } else {
            if (v === 1) hReads++;
            if (v === 2) hWrites++;
          }
        }
      }
    }
    expect(dWrites).toBeGreaterThan(0);
    expect(hReads / hWrites).toBeGreaterThan(2.5);
    expect(dReads / dWrites).toBeLessThan(1.2);
  });
});
