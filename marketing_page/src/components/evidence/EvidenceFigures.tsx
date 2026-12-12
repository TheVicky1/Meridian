"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

export type EvidenceFigure = {
  value: number;
  suffix: string;
  text: string;
};

export default function EvidenceFigures({ figures }: { figures: EvidenceFigure[] }) {
  const listRef = useRef<HTMLUListElement>(null);
  const reducedMotion = useReducedMotion();
  const [shown, setShown] = useState(false);
  const [counts, setCounts] = useState<number[]>(() => figures.map((f) => f.value));

  useEffect(() => {
    if (reducedMotion) {
      setShown(true);
      setCounts(figures.map((f) => f.value));
      return;
    }

    const el = listRef.current;
    if (!el) return;

    let raf = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        io.disconnect();
        setShown(true);

        const duration = 900;
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - t, 3);
          setCounts(figures.map((f) => Math.round(f.value * eased)));
          if (t < 1) {
            raf = requestAnimationFrame(tick);
          }
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.2 },
    );

    io.observe(el);
    return () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [figures, reducedMotion]);

  return (
    <ul
      ref={listRef}
      data-shown={shown ? "" : undefined}
      className="evidence-figures grid grid-cols-1 border-t border-rule-night md:grid-cols-3"
    >
      {figures.map((f, k) => (
        <li
          key={f.text}
          style={{ "--figure-delay": `${k * 110}ms` } as React.CSSProperties}
          className={`evidence-figure group relative py-8 md:pt-8 md:pb-2 ${
            k > 0 ? "border-t border-rule-night md:border-t-0 md:border-l md:pl-6" : "md:pr-6"
          }`}
        >
          <p
            className="tabular-nums text-[44px] leading-[0.98] font-medium tracking-[-0.035em] text-paper transition-colors duration-300 group-hover:text-signal md:text-[56px]"
            style={{ fontStretch: "88%" }}
          >
            {shown || reducedMotion ? counts[k] : 0}
            {f.suffix}
          </p>
          <p className="mt-4 max-w-[32ch] text-[15px] leading-[1.5] text-fog transition-colors duration-300 group-hover:text-paper/85">
            {f.text}
          </p>
        </li>
      ))}
    </ul>
  );
}
