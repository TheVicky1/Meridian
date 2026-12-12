"use client";
import { useEffect, useRef } from "react";
import { REPLIES, pickOther, scrambleFrame } from "@/lib/scramble";

const ROWS = 5;
const EVERY_MS = 2200;
const SCRAMBLE_MS = 500;

/**
 * "What it said": five runs of the same task, each worded differently. Every
 * 2.2s one row re-rolls into another reply with a 0.5s scramble. Text is set
 * imperatively, so the re-rolls never re-render React.
 */
export default function SaidPanel({ running }: { running: boolean }) {
  const rowRefs = useRef<(HTMLSpanElement | null)[]>([]);
  // Which reply each row is showing; survives pauses.
  const shown = useRef<number[]>(Array.from({ length: ROWS }, (_, i) => i));

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let pending: { el: HTMLSpanElement; to: string } | null = null;

    const settle = () => {
      cancelAnimationFrame(raf);
      if (pending) pending.el.textContent = pending.to;
      pending = null;
    };

    const reroll = () => {
      settle();
      const row = Math.floor(Math.random() * ROWS);
      const el = rowRefs.current[row];
      const next = pickOther(REPLIES.length, shown.current, Math.random);
      if (!el || next < 0) return;
      const from = REPLIES[shown.current[row]];
      const to = REPLIES[next];
      shown.current[row] = next;
      pending = { el, to };
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / SCRAMBLE_MS);
        el.textContent = scrambleFrame(from, to, t, Math.random);
        if (t < 1) raf = requestAnimationFrame(tick);
        else pending = null;
      };
      raf = requestAnimationFrame(tick);
    };

    const id = setInterval(reroll, EVERY_MS);
    return () => {
      clearInterval(id);
      settle();
    };
  }, [running]);

  return (
    <ol>
      {Array.from({ length: ROWS }, (_, i) => (
        <li
          key={i}
          className="flex min-h-[72px] items-center border-t border-rule-night px-5 py-3 first:border-t-0 md:h-16 md:min-h-0 md:px-6 md:py-0"
        >
          <span
            ref={(el) => {
              rowRefs.current[i] = el;
            }}
            className="block text-[15.5px] leading-[1.45] text-paper/95 md:truncate"
          >
            {REPLIES[i]}
          </span>
        </li>
      ))}
    </ol>
  );
}
