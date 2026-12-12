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
import { lerp } from "@/lib/effortDrift";
import { AXES, type Effort, METHOD_NOTE } from "@/lib/figureData";
import { easeOut } from "@/lib/scroll";

/** Autoplay: flip to medium this long after the story is ≥40% in view. */
const AUTOPLAY_MS = 1200;
const COUNT_MS = 900;
const COUNT_DELAY_MS = 150;
const FILES = AXES[0];
const TARGETS: Record<Effort, number> = { high: FILES.high, medium: FILES.medium };

/**
 * Figure 1 — one config value flips and the agent does less work. The switch drives
 * one orchestrated transition (CSS keyed off `data-effort`, the counter via rAF);
 * it autoplays once, and reduced motion lands on the medium end state.
 */
export default function Figure() {
  const storyRef = useRef<HTMLDivElement>(null);
  const filesRef = useRef<HTMLSpanElement>(null);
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

  // Counter: written straight to the DOM each frame.
  useEffect(() => {
    const apply = (v: number) => {
      counted.current = v;
      if (filesRef.current) filesRef.current.textContent = v.toFixed(1);
    };
    const from = counted.current;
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
      apply(lerp(from, to, k));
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
        <div className="col-span-12 text-center">
          <RevealHeading>Same model. Silent effort drop.</RevealHeading>
        </div>

        <figure
          className="figure-root col-span-12 mt-16 grid grid-cols-12 gap-x-6 md:mt-24"
          data-effort={effort}
          data-flip={flips === 0 ? undefined : flips % 2 ? "a" : "b"}
        >
          <figcaption className="sr-only">{METHOD_NOTE}</figcaption>

          <div ref={storyRef} className="col-span-12 grid grid-cols-12 gap-x-6 gap-y-16">
            <div className="col-span-12">
              <EffortSwitch value={effort} onChange={onSwitch} />
            </div>

            <div className="col-span-12 min-w-0 lg:col-span-7">
              <ActionTapes />
            </div>
            <div className="col-span-12 lg:col-span-4 lg:col-start-9 lg:self-center">
              <p className="big-figure" style={{ fontStretch: "88%" }} aria-hidden>
                <span className="text-signal">{FILES.highText}</span>
                <span className="big-arrow">→</span>
                <span ref={filesRef} className="big-now">
                  {FILES.highText}
                </span>
              </p>
              <p className="mt-4 text-[14px] text-fog">files read before each edit</p>
              <p className="sr-only" aria-live="polite">
                {effort === "medium"
                  ? `Files read per edit fell from ${FILES.highText} to ${FILES.mediumText}.`
                  : `Files read per edit: ${FILES.highText}.`}
              </p>
            </div>
          </div>

          <div className="col-span-12 mt-16 grid grid-cols-12 gap-x-6 gap-y-16 border-t border-rule-night pt-14 md:mt-20 md:pt-16">
            <div className="col-span-12 min-w-0 lg:col-span-7">
              <Dumbbell effort={effort} />
            </div>
            <div className="col-span-12 lg:col-span-4 lg:col-start-9">
              <Verdict effort={effort} />
            </div>
          </div>
        </figure>
      </Container>
    </Section>
  );
}
