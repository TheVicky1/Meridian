"use client";
import { useEffect, useRef } from "react";
import { statementProgress, wordLevel } from "@/lib/close";

const TEXT = "Autonomy without a record is just hope.";
const WORDS = TEXT.split(" ");
const FOG: [number, number, number] = [140, 139, 132];
const PAPER: [number, number, number] = [245, 244, 239];

const mix = (t: number) =>
  `rgb(${FOG.map((f, i) => Math.round(f + (PAPER[i] - f) * t)).join(",")})`;

/**
 * SPEC §3.10 — the closing statement, display size, centred. As it rises
 * through the viewport its words go from fog to paper one by one. Colour is
 * written straight to the spans (no React re-renders); only scrolls while the
 * statement is near the viewport do work. Reduced motion: all paper, static.
 */
export default function ScrubStatement({ reducedMotion }: { reducedMotion: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const spans = Array.from(el.querySelectorAll<HTMLSpanElement>("[data-word]"));
    if (reducedMotion) {
      spans.forEach((s) => (s.style.color = mix(1)));
      return;
    }
    let raf = 0;
    let active = false;
    let last = -1;
    const update = () => {
      raf = 0;
      const p = statementProgress(el.getBoundingClientRect().top, window.innerHeight);
      if (p === last) return;
      last = p;
      spans.forEach((s, i) => (s.style.color = mix(wordLevel(p, i, spans.length))));
    };
    const schedule = () => {
      if (active && !raf) raf = requestAnimationFrame(update);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        active = e.isIntersecting;
        // Settle on every transition so fast flings land at 0 or 1.
        if (raf) cancelAnimationFrame(raf);
        update();
      },
      { rootMargin: "100px 0px" },
    );
    io.observe(el);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      io.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion]);

  return (
    <h2
      ref={ref}
      className="scrub-statement mx-auto max-w-[14ch] text-balance text-center text-[48px] font-medium leading-[0.98] tracking-[-0.035em] text-fog md:text-[88px]"
      style={{ fontStretch: "88%" }}
    >
      {WORDS.map((w, i) => (
        <span key={i} data-word="">
          {w}
          {i < WORDS.length - 1 ? " " : ""}
        </span>
      ))}
    </h2>
  );
}
