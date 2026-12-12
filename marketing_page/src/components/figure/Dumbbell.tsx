"use client";
import { type CSSProperties, type KeyboardEvent, useRef, useState } from "react";
import { AXES, type Effort } from "@/lib/figureData";
import { dumbbellRows } from "@/lib/effortDrift";

const ROWS = dumbbellRows(AXES);
const FIRST_UNFLAGGED = ROWS.findIndex((r) => !r.flagged);

/**
 * What changed: one row per behaviour. A signal tick marks the baseline (pinned at
 * BASELINE_X), the dot is the current value and slides on flip (CSS transition on
 * `--now`). Flagged rows turn drift on medium. Marks are aria-hidden; a visually
 * hidden table carries the data; rows are focusable tooltip targets from md up.
 */
export default function Dumbbell({ effort }: { effort: Effort }) {
  const medium = effort === "medium";
  const [active, setActive] = useState<number | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const hitRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let k: number;
    if (e.key === "ArrowDown" || e.key === "ArrowRight") k = (i + 1) % ROWS.length;
    else if (e.key === "ArrowUp" || e.key === "ArrowLeft") k = (i - 1 + ROWS.length) % ROWS.length;
    else if (e.key === "Escape") {
      setActive(null);
      return;
    } else return;
    e.preventDefault();
    setFocusIdx(k);
    hitRefs.current[k]?.focus();
  };

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2 text-[13.5px] text-fog">
        <span>What changed</span>
        <ul aria-hidden className="flex items-center gap-5 text-[12.5px]">
          <li className="flex items-center gap-2">
            <span className="db-key-tick" />
            Baseline
          </li>
          <li className="flex items-center gap-2">
            <span className="db-key-dot" data-effort={effort} />
            Now
          </li>
        </ul>
      </div>

      <ol className="mt-5" role="group" aria-label="Behaviours: baseline and now">
        {ROWS.map((r, i) => {
          const flagged = medium && r.flagged;
          const now = medium ? r.now : r.base;
          const text = `${r.highText} → ${medium ? r.mediumText : r.highText}`;
          return (
            <li
              key={r.label}
              className="db-row"
              data-flagged={flagged || undefined}
              data-gap={i === FIRST_UNFLAGGED || undefined}
              style={{ "--base": r.base, "--now": now, "--r": i } as CSSProperties}
            >
              <span className="db-label" aria-hidden>
                {r.label}
                <span className="db-mark">▼</span>
              </span>
              <span className="db-track" aria-hidden>
                <span className="db-axis" />
                <span className="db-line" />
                <span className="db-tick" />
                <span className="db-dot" data-on={active === i || undefined} />
                {active === i && (
                  <span className="db-tip">
                    <span className="block text-fog">{r.label}</span>
                    <span className="font-mono text-paper">{text}</span>
                  </span>
                )}
              </span>
              <span className="db-delta font-mono" aria-hidden>
                {medium ? r.deltaText : "0%"}
              </span>
              <button
                ref={(el) => {
                  hitRefs.current[i] = el;
                }}
                type="button"
                className="db-hit"
                tabIndex={i === focusIdx ? 0 : -1}
                aria-label={`${r.label}: ${text}`}
                onPointerEnter={() => setActive(i)}
                onPointerLeave={() => setActive((v) => (v === i ? null : v))}
                onFocus={() => {
                  setFocusIdx(i);
                  setActive(i);
                }}
                onBlur={() => setActive((v) => (v === i ? null : v))}
                onKeyDown={(e) => onKeyDown(e, i)}
              />
            </li>
          );
        })}
      </ol>

      <div className="sr-only">
        <table>
          <caption>Behaviour at high effort (baseline) and at {effort} effort (now)</caption>
          <thead>
            <tr>
              <th scope="col">Behaviour</th>
              <th scope="col">Baseline</th>
              <th scope="col">Now</th>
              <th scope="col">Change</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td>{r.highText}</td>
                <td>{medium ? r.mediumText : r.highText}</td>
                <td>
                  {medium ? r.deltaText : "0%"}
                  {medium && r.flagged ? " (flagged)" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

