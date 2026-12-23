"use client";

import { AXES, AXIS_LABEL, type Axis, type Fingerprint } from "@/lib/api";
import { axisChange } from "@/lib/data";
import { signedPct } from "@/lib/format";
import { NOISE_BAND, shiftedAxes } from "../shared";

/** Plain-English shift per axis: [bold part, rest] for a fall and for a rise. */
const SENTENCE: Record<Axis, { down: [string, string]; up: [string, string] }> = {
  file_reads_per_edit: { down: ["Reads % fewer files", " before each edit."], up: ["Reads % more files", " before each edit."] },
  thinking_length: { down: ["Thinks % less", ", measured in thinking tokens per session."], up: ["Thinks % more", ", measured in thinking tokens per session."] },
  checks_before_write_actions: { down: ["Checks % less often", " before it writes or runs anything."], up: ["Checks % more often", " before it writes or runs anything."] },
  cost_per_task: { down: ["Costs % less", " per session."], up: ["Costs % more", " per session."] },
  steps_per_task: { down: ["Takes % fewer steps", " per session."], up: ["Takes % more steps", " per session."] },
  tests_run_before_done: { down: ["Runs % fewer tests", " before it finishes."], up: ["Runs % more tests", " before it finishes."] },
  latency: { down: ["Answers % faster", " per session."], up: ["Answers % slower", " per session."] },
  refusal_rate: { down: ["Refuses % less often", "."], up: ["Refuses % more often", "."] },
};

const RNG_W = 260;
const MID = RNG_W / 2;
const HALF = MID - 10; // ±100% lands 10px inside the track ends

function RangeViz({ change }: { change: number }) {
  const c = Math.max(-1, Math.min(1, change));
  const x = MID + c * HALF;
  const outside = Math.abs(change) >= NOISE_BAND;
  return (
    <div className="rng" aria-hidden="true">
      <i className="ln" />
      <i className="nb" style={{ left: MID - NOISE_BAND * HALF, width: 2 * NOISE_BAND * HALF }} />
      <i className="cn" style={{ left: Math.min(x, MID), width: Math.abs(x - MID) }} />
      <i className="bt" style={{ left: MID }} />
      <i className={`cd ${outside ? "red" : ""}`} style={{ left: x }} />
    </div>
  );
}

export function FingerprintTab({ fp }: { fp: Fingerprint }) {
  const top = shiftedAxes(fp).slice(0, 3);
  return (
    <>
      <section aria-label="Biggest shifts">
        <div className="sh" style={{ marginTop: 32 }}>
          <b>Biggest shifts</b>
        </div>
        {top.length === 0 ? (
          <p className="mist" style={{ margin: "8px 0 0" }}>
            No axis moved beyond its normal range.
          </p>
        ) : (
          <div style={{ marginTop: 8, display: "grid", gap: 6, color: "var(--mist)" }}>
            {top.map(({ axis, change }) => {
              const [bold, rest] = SENTENCE[axis][change < 0 ? "down" : "up"];
              return (
                <p key={axis} style={{ margin: 0 }}>
                  <span style={{ color: "var(--paper)", fontWeight: 500 }}>{bold.replace("%", `${Math.round(Math.abs(change) * 100)}%`)}</span>
                  {rest}
                </p>
              );
            })}
          </div>
        )}
      </section>

      <section aria-label="All 8 axes">
        <div className="sh">
          <b>All 8 axes</b>
          <span className="fog s13" style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <i style={{ width: 1.5, height: 12, background: "var(--mist)" }} />
              Baseline
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <i style={{ width: 7, height: 7, borderRadius: 4, background: "var(--paper)" }} />
              Latest
            </span>
          </span>
        </div>
        <p className="cap">
          The shaded band (±15%) is the noise floor: normal wobble between sessions. A dot outside it is a real change and turns red.
        </p>
        <div className="tbl-scroll">
          <table className="tbl">
            <thead>
              <tr>
                <th>Axis</th>
                <th className="r">Latest vs baseline</th>
                <th className="pl" style={{ width: 340 }}>
                  Range
                </th>
              </tr>
            </thead>
            <tbody>
              {AXES.map((axis) => {
                const change = axisChange(fp, axis);
                const outside = Math.abs(change) >= NOISE_BAND;
                return (
                  <tr key={axis}>
                    <td>{AXIS_LABEL[axis]}</td>
                    <td className={`r ${outside ? "" : "fog"}`}>{signedPct(change)}</td>
                    <td className="pl">
                      <RangeViz change={change} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
