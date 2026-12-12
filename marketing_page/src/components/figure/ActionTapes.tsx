import type { CSSProperties } from "react";
import type { Ref } from "react";
import { TASK } from "@/lib/figureData";
import { type ActionKind, TAPE, tapeColumns, tapeOf } from "@/lib/effortDrift";

const { template, column } = tapeColumns(TAPE);
const HIGH_CALLS = tapeOf("high").length;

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

/** A legend glyph (fixed size). */
function Key({ kind, label, ghost = false }: { kind: ActionKind; label: string; ghost?: boolean }) {
  return (
    <li className="flex items-center gap-2">
      <span className="tape-key" data-kind={kind} data-ghost={ghost || undefined} />
      <span className="leading-none">{label}</span>
    </li>
  );
}

/**
 * Same task, two runs: the baseline tape (signal) and the current one (paper).
 * On medium the current tape rebuilds left to right; the calls it no longer makes
 * stay in place as faint drift outlines. `callsRef` is the live call count, which
 * the section counts imperatively.
 */
export default function ActionTapes({ callsRef }: { callsRef: Ref<HTMLSpanElement> }) {
  return (
    <div aria-hidden="true">
      <div className="flex items-baseline justify-between gap-4 text-[13.5px] text-fog">
        <span>Same task, two runs</span>
        <span className="font-mono text-[12px]">{TASK}</span>
      </div>

      <div className="mt-6 grid gap-y-5 md:mt-8 md:grid-cols-[88px_1fr] md:gap-x-6 md:gap-y-7">
        <div className="tape-label">
          <span className="text-[14px] text-paper">Baseline</span>
          <span className="font-mono text-[12px] text-fog">{HIGH_CALLS} calls</span>
        </div>
        <Tape row="base" />

        <div className="tape-label">
          <span className="tape-now-label text-[14px]">Now</span>
          <span className="tape-now-calls font-mono text-[12px]">
            <span ref={callsRef}>{HIGH_CALLS}</span> calls
          </span>
        </div>
        <Tape row="now" />
      </div>

      <ul className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3 font-mono text-[12px] text-fog md:mt-8 md:pl-[112px]">
        <Key kind="read" label="read" />
        <Key kind="check" label="check" />
        <Key kind="edit" label="edit" />
        <Key kind="test" label="test" />
        <Key kind="read" label="skipped" ghost />
      </ul>
    </div>
  );
}
