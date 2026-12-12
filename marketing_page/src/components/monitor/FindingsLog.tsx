"use client";
import { type RefObject, useImperativeHandle, useRef, useState } from "react";
import { ROW_TEMPLATES, formatClock, latestRow, rowClock, templateIndex } from "@/lib/monitor";

export type FindingsLogApi = { advance: (t: number) => void };

/** Rows rendered: five in view plus one leaving under the mask. */
const KEPT = 6;

/**
 * The findings log (SPEC §3.5). Driven by the lane canvas's clock: `advance(t)`
 * is called every frame and commits one state update per new row (2.4s).
 */
export default function FindingsLog({
  apiRef,
  live,
  reducedMotion,
}: {
  apiRef: RefObject<FindingsLogApi | null>;
  /** True while the lane canvas's clock is running (in view, visible, not paused). */
  live: boolean;
  reducedMotion: boolean;
}) {
  const initial = latestRow(0);
  const [head, setHead] = useState(initial);
  const headRef = useRef(initial);
  /** Rows at or before this index were already in the log (no entrance). */
  const firstLive = useRef(initial);

  useImperativeHandle(
    apiRef,
    () => ({
      advance(t: number) {
        const k = latestRow(t);
        if (k === headRef.current) return;
        if (k < headRef.current) firstLive.current = k; // clock restarted
        headRef.current = k;
        setHead(k);
      },
    }),
    [],
  );

  // Reduced motion: five static rows, newest the headline finding.
  const top = reducedMotion ? 0 : head;
  const rows: number[] = [];
  for (let k = top; k > top - (reducedMotion ? 5 : KEPT); k--) rows.push(k);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-rule-night text-[13.5px]">
        <span className="text-fog">Findings</span>
        <span className="flex items-center gap-2 text-paper">
          <span
            aria-hidden="true"
            className="monitor-live h-1.5 w-1.5 bg-signal"
            data-paused={live && !reducedMotion ? undefined : ""}
          />
          Live
        </span>
      </div>
      <ol className="monitor-log relative min-h-0 flex-1 overflow-hidden" aria-label="Findings">
        {rows.map((k) => {
          const tpl = ROW_TEMPLATES[templateIndex(k)];
          const pos = top - k;
          const entering = !reducedMotion && k > firstLive.current;
          return (
            <li
              key={k}
              className="monitor-row absolute inset-x-0 top-0 h-[72px]"
              style={{ transform: `translateY(${pos * 72}px)` }}
            >
              <div
                className={`flex h-full items-start gap-4 border-b border-rule-night pt-4 ${
                  entering && pos === 0 ? "monitor-row-in" : ""
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-[7px] h-[7px] w-[7px] shrink-0 ${tpl.tone === "drift" ? "bg-drift" : "bg-paper"}`}
                />
                <div className="min-w-0">
                  <p className="truncate text-[15px] leading-[20px] text-paper">{tpl.title}</p>
                  <p className="mt-1.5 truncate font-mono text-[12px] leading-[16px] text-fog">
                    <span className="hidden md:inline">{formatClock(rowClock(k))} · </span>
                    {tpl.meta}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
