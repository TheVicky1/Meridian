"use client";
import { useRef } from "react";
import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import DidPanel, { GlyphLegend } from "@/components/thesis/DidPanel";
import SaidPanel from "@/components/thesis/SaidPanel";
import { useInView } from "@/hooks/useInView";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** SPEC §3.3 — "Words vary every run. Actions don't." */
export default function Thesis() {
  const frameRef = useRef<HTMLDivElement>(null);
  const didRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const onScreen = useInView(frameRef, 0);
  const didSeen = useInView(didRef, 0.6, true);

  return (
    <Section id="thesis" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading>Words vary every run. Actions don&rsquo;t.</RevealHeading>
          <p className="mt-6 max-w-[70ch] text-balance text-fog">
            Meridian fingerprints what your agent does: which tools, in what order, how much it
            reads before it writes.
          </p>
        </div>

        <div className="col-span-12 mt-14 md:mt-20">
          <div
            ref={frameRef}
            className="grid grid-cols-1 border border-rule-night md:grid-cols-12"
          >
            <figure aria-hidden="true" className="md:col-span-7">
              <figcaption className="flex h-12 items-center justify-between border-b border-rule-night px-5 text-[13.5px] text-fog md:px-6">
                <span>What it said</span>
                <span className="font-mono text-[12px]">Fix auth bug #142</span>
              </figcaption>
              <SaidPanel running={onScreen && !reducedMotion} />
            </figure>
            <figure
              ref={didRef}
              aria-hidden="true"
              className="border-t border-rule-night md:col-span-5 md:border-t-0 md:border-l"
            >
              <figcaption className="flex h-12 items-center border-b border-rule-night px-5 text-[13.5px] text-fog md:px-6">
                What it did
              </figcaption>
              <DidPanel drifted={didSeen || reducedMotion} />
            </figure>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-12">
            <div className="px-5 pt-4 md:col-span-5 md:col-start-8 md:px-6">
              <GlyphLegend />
            </div>
          </div>
        </div>
      </Container>
      <p className="sr-only">
        Five runs of the same task, fix auth bug 142, each reply worded differently, while every
        run made the same tool calls: six reads, one edit, one test. In run four the reads fall
        from six to two and the test is skipped. The wording was always noisy; the change in
        actions is the signal.
      </p>
    </Section>
  );
}
