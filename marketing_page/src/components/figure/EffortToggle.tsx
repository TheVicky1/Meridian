"use client";
import { type KeyboardEvent, useId, useRef } from "react";
import type { Effort } from "@/lib/figureData";

const OPTIONS: Effort[] = ["high", "medium"];

/** Segmented `thinking_effort` control with radio-group semantics (arrows, Home/End). */
export default function EffortToggle({
  value,
  onChange,
}: {
  value: Effort;
  onChange: (v: Effort) => void;
}) {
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
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span id={labelId} className="font-mono text-[13px] text-fog">
        thinking_effort
      </span>
      <div role="radiogroup" aria-labelledby={labelId} className="effort-toggle">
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
              className="effort-option font-mono"
            >
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}
