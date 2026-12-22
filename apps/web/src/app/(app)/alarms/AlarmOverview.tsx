"use client";

import { AXES, AXIS_LABEL, type Axis } from "@/lib/api";
import type { AlarmRow } from "@/lib/data";
import { fixed } from "@/lib/format";

/** Axes the detector flagged; older alarms without that list fall back to clearly moved axes. */
function movedAxes(alarm: AlarmRow): Axis[] {
  const rd = alarm.radar_diff;
  // Only axes with a numeric ratio can be drawn; a flagged axis without one would be NaN.
  const hasValue = (a: Axis) => typeof rd[a] === "number" && Number.isFinite(rd[a]);
  const flagged = (rd.drifted_axes || []).filter(
    (a): a is Axis => (AXES as readonly string[]).includes(a) && hasValue(a as Axis),
  );
  if (flagged.length) return flagged;
  return AXES.filter((a) => hasValue(a) && Math.abs((rd[a] as number) - 1) > 0.15);
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

const BIG = 0.15;

function ShiftRow({
  label,
  grey,
  red,
  strong,
  right,
}: {
  label: string;
  grey?: number;
  red: number;
  strong: boolean;
  right: string;
}) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "200px 1fr 120px",
        gap: 24,
        alignItems: "center",
        height: 40,
      }}
    >
      <span>{label}</span>
      <span
        style={{
          position: "relative",
          height: 8,
          borderRadius: 4,
          background: "#121210",
          overflow: "hidden",
        }}
      >
        <i
          style={{
            position: "absolute",
            inset: "0 auto 0 0",
            width: `${Math.max(red, 0.01) * 100}%`,
            borderRadius: 4,
            background: strong ? "var(--drift)" : "#4a4a45",
          }}
        />
        {grey != null && (
          <i
            style={{
              position: "absolute",
              inset: "0 auto 0 0",
              width: `${Math.max(grey, 0.008) * 100}%`,
              background: "#2e2e2a",
            }}
          />
        )}
      </span>
      <span className="fog s13 tn" style={{ textAlign: "right" }}>
        {right}
      </span>
    </div>
  );
}

export function AlarmOverview({ alarm }: { alarm: AlarmRow }) {
  const rd = alarm.radar_diff;
  const summary = rd.summary || alarm.evidence_pack.plain_english_report;
  const axes = movedAxes(alarm);
  const noise = rd.noise_floor;
  const shift = rd.observed_shift;
  const scale = finite(noise) && finite(shift) ? Math.max(noise, shift) : 0;

  return (
    <>
      <p style={{ margin: "32px 0 0", maxWidth: 720, color: "var(--mist)" }}>
        {summary ||
          "Behaviour moved away from this agent’s baseline by more than normal day-to-day noise."}{" "}
        The likely cause is on the Cause tab.
      </p>

      <div className="sh">
        <b>Shift against noise floor</b>
      </div>
      <p className="cap">
        Grey is the noise floor, how far two normal days differ. Red is this
        alarm’s shift. On axis rows 1.00 is baseline.
      </p>
      <div style={{ display: "grid", gap: 4, maxWidth: "var(--block)" }}>
        {scale > 0 && (
          <ShiftRow
            label="All behaviour"
            grey={noise! / scale}
            red={shift! / scale}
            strong={shift! > noise!}
            right={`${fixed(shift, 2)} vs ${fixed(noise, 2)}`}
          />
        )}
        {axes.map((a) => {
          const v = rd[a] as number;
          const change = Math.abs(v - 1);
          return (
            <ShiftRow
              key={a}
              label={AXIS_LABEL[a]}
              red={Math.min(change, 1)}
              strong={change > BIG}
              right={`${fixed(v, 2)} vs 1.00`}
            />
          );
        })}
      </div>
      {rd.current_sessions != null && rd.baseline_sessions != null && (
        <p className="help" style={{ marginTop: 16, maxWidth: 760 }}>
          From {rd.current_sessions} recent and {rd.baseline_sessions} baseline
          sessions. The first row is an energy distance across all eight axes.
        </p>
      )}
    </>
  );
}
