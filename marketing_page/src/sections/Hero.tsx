"use client";
import { useRef, useState } from "react";
import Container from "@/components/Container";
import PauseButton from "@/components/PauseButton";
import PillLink from "@/components/PillLink";
import Section from "@/components/Section";
import TransitCanvas from "@/components/hero/TransitCanvas";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import { APP_URL } from "@/lib/config";

/** SPEC §3.2 — "Transit": centered 3D stipple globe with simultaneous coalescing headline & CTA. */
export default function Hero() {
  const trackRef = useRef<HTMLDivElement>(null);
  const { progressRef, subscribe } = useScrollProgress(trackRef);
  const reducedMotion = useReducedMotion();
  const [paused, setPaused] = useState(false);

  return (
    <Section id="record" rule={false} className="h-[180vh] motion-reduce:h-svh">
      <div ref={trackRef} className="absolute inset-0" aria-hidden="true" />
      <div className="sticky top-0 flex h-svh items-center justify-center overflow-hidden">
        <TransitCanvas
          progressRef={progressRef}
          subscribe={subscribe}
          paused={paused}
          reducedMotion={reducedMotion}
        />

        <Container className="relative z-10">
          <div className="col-span-12 flex flex-col items-center text-center">
            <h1 className="hero-coalesce font-display max-w-[18ch] text-[48px] leading-[1.02] font-medium tracking-[-0.03em] text-paper drop-shadow-[0_4px_28px_rgba(0,0,0,0.9)] md:text-[76px]">
              The black box recorder for AI agents.
            </h1>
            <div className="hero-cta-coalesce mt-8">
              <PillLink href={APP_URL}>Enter the Explorer</PillLink>
            </div>
          </div>
        </Container>

        {!reducedMotion && (
          <PauseButton
            label="globe animation"
            paused={paused}
            onToggle={() => setPaused((v) => !v)}
            className="absolute bottom-5 right-4 z-20 md:bottom-8 md:right-6"
          />
        )}
      </div>
    </Section>
  );
}
