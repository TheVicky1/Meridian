import type { CSSProperties } from "react";
import { TAPE, tapeColumns } from "@/lib/effortDrift";

const { template, column } = tapeColumns(TAPE);

function Tape({ row }: { row: "base" | "now" }) {
  return (
    <div className="tape" data-row={row} style={{ gridTemplateColumns: template }}>
      {TAPE.map((s, i) => (
        <span
          key={i}
          className="tape-glyph"
          data-kind={s.kind}
          data-drop={(row === "now" && !s.kept) || undefined}
          style={{ gridColumn: column[i], "--i": i } as CSSProperties}
        />
      ))}
    </div>
  );
}

/**
 * Same task, two runs: the baseline tape (signal) and the current one (paper).
 * On medium the current tape rebuilds left to right; the calls it no longer makes
 * stay in place as faint drift outlines.
 */
export default function ActionTapes() {
  return (
    <div aria-hidden="true" className="grid gap-y-4 md:grid-cols-[88px_1fr] md:items-end md:gap-x-6 md:gap-y-8">
      <span className="text-[14px] text-paper">Baseline</span>
      <Tape row="base" />
      <span className="tape-now-label mt-4 text-[14px] md:mt-0">Now</span>
      <Tape row="now" />
    </div>
  );
}
