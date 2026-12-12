"use client";
import { type KeyboardEvent, useId, useRef } from "react";
import type { Effort } from "@/lib/figureData";

const OPTIONS: Effort[] = ["high", "medium"];

/**
 * The section's control: a config line, `thinking_effort = "high"`, whose value is a
 * two-option radio group (arrows, Home/End). A thumb slides under the chosen value:
 * signal on the baseline value, drift on the changed one.
 */
export default function EffortSwitch({ value, onChange }: { value: Effort; onChange: (v: Effort) => void }) {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const select = (i: number) => {
    const k = (i + OPTIONS.length) % OPTIONS.length;
    onChange(OPTIONS[k]);
    refs.current[k]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") select(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") select(i - 1);
    else if (e.key === "Home") select(0);
    else if (e.key === "End") select(OPTIONS.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div className="effort-line font-mono">
      <span id={labelId} className="text-paper">
        thinking_effort
      </span>
      <span className="mx-[0.6ch] text-fog" aria-hidden>
        =
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="effort-switch" data-value={value}>
        <span className="effort-thumb" aria-hidden />
        {OPTIONS.map((o, i) => {
          const on = o === value;
          return (
            <button
              key={o}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              data-on={on || undefined}
              onClick={() => onChange(o)}
              onKeyDown={(e) => onKeyDown(e, i)}
              aria-label={o}
              className="effort-opt"
            >
              &ldquo;{o}&rdquo;
            </button>
          );
        })}
      </div>
    </div>
  );
}
