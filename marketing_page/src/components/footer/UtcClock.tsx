"use client";
import { useEffect, useRef, useState } from "react";
import { formatUtc, greenwichLabel } from "@/lib/dither";

/**
 * Live Greenwich time, `UTC 14:15:25 · 0° 00′ 00″`. Ticks on the whole UTC
 * second while visible; stops off-screen and in hidden tabs. Renders a blank
 * time on the server so hydration never mismatches.
 */
export default function UtcClock() {
  const ref = useRef<HTMLSpanElement>(null);
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let timer = 0;
    let inView = false;
    const running = () => inView && !document.hidden;
    const tick = () => {
      timer = 0;
      setNow(new Date());
      if (running()) timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 8);
    };
    const sync = () => {
      if (timer) clearTimeout(timer);
      timer = 0;
      if (running()) tick();
    };
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      if (timer) clearTimeout(timer);
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <span ref={ref} className="inline-flex items-center gap-3 font-mono text-[12.5px] tabular-nums">
      <span aria-hidden="true" className="h-3 w-px bg-signal" />
      <span>
        UTC{" "}
        <time className="text-paper" dateTime={now ? `${now.toISOString().slice(0, 19)}Z` : undefined}>
          {now ? formatUtc(now) : "--:--:--"}
        </time>{" "}
        · {greenwichLabel()}
      </span>
    </span>
  );
}
