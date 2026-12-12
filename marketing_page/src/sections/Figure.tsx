"use client";
import { useEffect, useRef, useState } from "react";
import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import ActionTapes from "@/components/figure/ActionTapes";
import Dumbbell from "@/components/figure/Dumbbell";
import EffortSwitch from "@/components/figure/EffortSwitch";
import Verdict from "@/components/figure/Verdict";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { lerp, tapeOf } from "@/lib/effortDrift";
import { AXES, type Effort, METHOD_NOTE } from "@/lib/figureData";
import { easeOut } from "@/lib/scroll";

/** Autoplay: flip to medium this long after the story is ≥40% in view. */
const AUTOPLAY_MS = 1200;
const COUNT_MS = 900;
const COUNT_DELAY_MS = 150;
const FILES = AXES[0];
const TARGETS: Record<Effort, { files: number; calls: number }> = {
  high: { files: FILES.high, calls: tapeOf("high").length },
  medium: { files: FILES.medium, calls: tapeOf("medium").length },
};

/**
 * Figure 1 — one config value flips and the agent does less work. The switch drives
 * one orchestrated transition (CSS keyed off `data-effort`, counters via rAF);
 * it autoplays once, and reduced motion lands on the medium end state.
 */
export default function Figure() {
  const storyRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef<HTMLSpanElement>(null);
  const callsRef = useRef<HTMLSpanElement>(null);
  const counted = useRef(TARGETS.high);
  const interacted = useRef(false);
  const reduced = useReducedMotion();
  const [effort, setEffort] = useState<Effort>("high");
  const [flips, setFlips] = useState(0);

  // Reduced motion: the end state, no autoplay.
  useEffect(() => {
    if (reduced && !interacted.current) setEffort("medium");
  }, [reduced]);

  // Autoplay once when the story is ≥40% in view and the user has not interacted.
  useEffect(() => {
    if (reduced) return;
    const el = storyRef.current;
    if (!el) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (timer) return;
          timer = window.setTimeout(() => {
            io.disconnect();
            if (!interacted.current) {
              setEffort("medium");
              setFlips((n) => n + 1);
            }
          }, AUTOPLAY_MS);
        } else if (timer) {
          window.clearTimeout(timer);
          timer = 0;
        }
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [reduced]);

  // Counters: written straight to the DOM each frame.
  useEffect(() => {
    const apply = (v: { files: number; calls: number }) => {
      counted.current = v;
      if (filesRef.current) filesRef.current.textContent = v.files.toFixed(1);
      if (callsRef.current) callsRef.current.textContent = String(Math.round(v.calls));
    };
    const from = { ...counted.current };
    const to = TARGETS[effort];
    if (reduced) {
      apply(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + COUNT_DELAY_MS;
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - t0) / COUNT_MS));
      const k = easeOut(t);
      apply({ files: lerp(from.files, to.files, k), calls: lerp(from.calls, to.calls, k) });
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [effort, reduced]);

  const onSwitch = (next: Effort) => {
    interacted.current = true;
    if (next === effort) return;
    setEffort(next);
    setFlips((n) => n + 1);
  };

  return (
    <Section id="figure" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 lg:col-span-9">
          <RevealHeading>Same model. Silent effort drop.</RevealHeading>
        </div>

        <figure
          className="figure-root col-span-12 mt-12 md:mt-16"
          data-effort={effort}
          data-flip={flips === 0 ? undefined : flips % 2 ? "a" : "b"}
        >
          <div ref={storyRef}>
            {/* The switch */}
            <div className="flex flex-col gap-3 border-y border-rule-night py-6 md:flex-row md:items-center md:justify-between md:py-8">
              <EffortSwitch value={effort} onChange={onSwitch} />
              <p className="text-[13.5px] text-fog">Same model, same prompt, same tools.</p>
            </div>

            {/* Same task, two runs */}
            <div className="grid grid-cols-1 gap-y-10 py-10 md:py-14 lg:grid-cols-12 lg:gap-x-6">
              <div className="min-w-0 lg:col-span-8">
                <ActionTapes callsRef={callsRef} />
              </div>
              <div className="lg:col-span-4 lg:flex lg:flex-col lg:justify-center lg:border-l lg:border-rule-night lg:pl-10">
                <p className="big-figure" style={{ fontStretch: "88%" }} aria-hidden>
                  <span className="text-signal">{FILES.highText}</span>
                  <span className="big-arrow">→</span>
                  <span ref={filesRef} className="big-now">
                    {FILES.highText}
                  </span>
                </p>
                <p className="mt-3 text-[14px] text-fog">files read before each edit</p>
                <p className="sr-only" aria-live="polite">
                  {effort === "medium"
                    ? `Files read per edit fell from ${FILES.highText} to ${FILES.mediumText}.`
                    : `Files read per edit: ${FILES.highText}.`}
                </p>
              </div>
            </div>
          </div>

          {/* What changed · verdict */}
          <div className="grid grid-cols-1 border-t border-rule-night lg:grid-cols-12 lg:gap-x-6">
            <div className="min-w-0 pt-10 lg:col-span-7 lg:pt-12 lg:pr-4">
              <Dumbbell effort={effort} />
            </div>
            <div className="mt-12 border-t border-rule-night pt-10 lg:col-span-5 lg:mt-0 lg:border-t-0 lg:border-l lg:pt-12 lg:pl-10">
              <Verdict effort={effort} />
            </div>
          </div>

          <figcaption className="mt-12 max-w-[80ch] border-t border-rule-night pt-6 text-[12.5px] leading-relaxed text-fog md:mt-16">
            {METHOD_NOTE}
          </figcaption>
        </figure>
      </Container>
    </Section>
  );
}
