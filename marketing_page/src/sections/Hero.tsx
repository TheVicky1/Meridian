"use client";
import { useCallback, useRef, useState } from "react";
import Container from "@/components/Container";
import PauseButton from "@/components/PauseButton";
import PillLink from "@/components/PillLink";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import DriftChips, { type DriftChipsApi } from "@/components/hero/DriftChips";
import TransitCanvas, { type ChipAnchors } from "@/components/hero/TransitCanvas";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import { APP_URL, WEATHER_URL } from "@/lib/config";

/** SPEC §3.2 — "Transit": the pinned hero globe. */
export default function Hero() {
  const trackRef = useRef<HTMLDivElement>(null);
  const chipsApi = useRef<DriftChipsApi | null>(null);
  const { progressRef, subscribe } = useScrollProgress(trackRef);
  const reducedMotion = useReducedMotion();
  const [paused, setPaused] = useState(false);

  const onFrame = useCallback((anchors: ChipAnchors, p: number) => {
    chipsApi.current?.update(anchors, p);
  }, []);

  return (
    <Section id="record" rule={false} className="h-[220vh] motion-reduce:h-svh">
      <div ref={trackRef} className="absolute inset-0" aria-hidden="true" />
      <div className="sticky top-0 h-svh overflow-hidden">
        <TransitCanvas
          progressRef={progressRef}
          subscribe={subscribe}
          paused={paused}
          reducedMotion={reducedMotion}
          onFrame={onFrame}
        />
        <div aria-hidden="true" className="hero-vignette pointer-events-none absolute inset-0" />
        <DriftChips apiRef={chipsApi} reducedMotion={reducedMotion} />

        <Container className="absolute inset-x-0 bottom-0 pb-12 md:pb-16">
          <div className="col-span-12 md:col-span-7">
            <RevealHeading as="h1" size="display" trigger="mount" delayMs={2000}>
              The black box recorder for AI agents.
            </RevealHeading>
            <p className="hero-rise mt-6 max-w-[52ch] text-[17px] leading-[1.5] text-fog md:text-[19px]">
              Change one URL. Know the hour your agent&rsquo;s behaviour shifts, why it shifted,
              and whether it is safe to ship.
            </p>
            <div className="hero-rise hero-rise-late mt-8 flex flex-wrap items-center gap-x-7 gap-y-4">
              <PillLink href={APP_URL}>Enter the Explorer</PillLink>
              <a
                href={WEATHER_URL}
                className="text-[15px] font-medium text-paper underline decoration-paper/40 underline-offset-[5px] transition-[text-decoration-color] duration-300 hover:decoration-paper"
              >
                Live weather report
              </a>
            </div>
          </div>
        </Container>

        {!reducedMotion && (
          <PauseButton
            label="globe animation"
            paused={paused}
            onToggle={() => setPaused((v) => !v)}
            className="absolute bottom-5 right-4 md:bottom-8 md:right-6"
          />
        )}
      </div>
      <p className="sr-only">
        Animation: thousands of glowing dots drift as a noisy cloud, then condense, pole to pole,
        into the meridians and parallels of a slowly turning globe. A fixed yellow line, the
        reference meridian, crosses its centre, and each meridian brightens as it passes. As you
        scroll, the dots of one meridian slip off their line and turn red as they cross the
        reference. Three readings appear beside it: files read per edit fell from 6.6 to 2.0,
        thinking length fell 70 percent, and drift confidence is 99.2 percent.
      </p>
    </Section>
  );
}
