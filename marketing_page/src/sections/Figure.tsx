"use client";
import { useEffect, useRef, useState } from "react";
import Container from "@/components/Container";
import PillLink from "@/components/PillLink";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import BisectBar from "@/components/figure/BisectBar";
import EffortToggle from "@/components/figure/EffortToggle";
import Radar from "@/components/figure/Radar";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { APP_URL } from "@/lib/config";
import { AXES, type Effort, METHOD_NOTE, VERDICT } from "@/lib/figureData";
import { lerp, percentChange } from "@/lib/radar";
import { easeOut } from "@/lib/scroll";

const COUNT_MS = 800;
const FILES = AXES[0];
const THINKING = AXES[1];
const TARGETS: Record<Effort, { files: number; thinking: number }> = {
  high: { files: FILES.high, thinking: 0 },
  medium: { files: FILES.medium, thinking: percentChange(THINKING.high, THINKING.medium) },
};

const fmtFiles = (v: number) => v.toFixed(1);
const fmtPct = (v: number) => {
  const r = Math.round(v);
  return r === 0 ? "0%" : `${r < 0 ? "−" : "+"}${Math.abs(r)}%`;
};

const BIG = "text-[34px] leading-[0.98] font-medium tracking-[-0.035em] tabular-nums sm:text-[44px] xl:text-[52px]";

/** SPEC §3.7 — Figure 1: the March 2026 regression, recreated as an interactive radar. */
export default function Figure() {
  const [effort, setEffort] = useState<Effort>("high");
  const reduced = useReducedMotion();
  const medium = effort === "medium";
  const filesRef = useRef<HTMLSpanElement>(null);
  const thinkRef = useRef<HTMLSpanElement>(null);
  const counted = useRef(TARGETS.high);

  useEffect(() => {
    const apply = (v: { files: number; thinking: number }) => {
      counted.current = v;
      if (filesRef.current) filesRef.current.textContent = fmtFiles(v.files);
      if (thinkRef.current) thinkRef.current.textContent = fmtPct(v.thinking);
    };
    const from = counted.current;
    const to = TARGETS[effort];
    if (reduced) {
      apply(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / COUNT_MS);
      const k = easeOut(t);
      apply({ files: lerp(from.files, to.files, k), thinking: lerp(from.thinking, to.thinking, k) });
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [effort, reduced]);

  const verdict = VERDICT[effort];

  return (
    <Section id="figure" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 lg:col-span-8">
          <p className="text-[13.5px] text-fog">Figure 1</p>
          <RevealHeading className="mt-4">March 2026, recreated.</RevealHeading>
        </div>

        <figure className="col-span-12 mt-14 grid grid-cols-12 gap-x-6 md:mt-20">
          <div className="col-span-12 lg:col-span-5 lg:col-start-8 lg:row-start-1">
            <EffortToggle value={effort} onChange={setEffort} />
          </div>

          <div className="col-span-12 mt-10 lg:col-span-7 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:pr-6">
            <Radar effort={effort} reduced={reduced} />
          </div>

          <div className="col-span-12 mt-12 lg:col-span-5 lg:col-start-8 lg:row-start-2 lg:mt-10">
            <p className="figure-verdict" data-effort={effort} aria-live="polite">
              <span className="figure-verdict-mark" aria-hidden />
              <span className="figure-verdict-text">{verdict.text}</span>
              <span className="font-mono text-[13px] text-fog">{verdict.stats}</span>
            </p>

            <dl className="mt-8 grid grid-cols-2 border-t border-rule-night">
              <div className="flex flex-col-reverse justify-end pt-6 pr-4">
                <dt className="mt-3 text-[15px] text-fog">files read / edit</dt>
                <dd className={BIG} style={{ fontStretch: "88%" }}>
                  {fmtFiles(FILES.high)} →{" "}
                  <span ref={filesRef} className={`inline-block min-w-[2.6ch] ${medium ? "text-drift" : ""}`}>
                    {fmtFiles(FILES.high)}
                  </span>
                </dd>
              </div>
              <div className="flex flex-col-reverse justify-end border-l border-rule-night pt-6 pl-6">
                <dt className="mt-3 text-[15px] text-fog">thinking length</dt>
                <dd className={BIG} style={{ fontStretch: "88%" }}>
                  <span ref={thinkRef} className={`inline-block min-w-[3.8ch] ${medium ? "text-drift" : ""}`}>
                    {fmtPct(0)}
                  </span>
                </dd>
              </div>
            </dl>

            <div className="mt-8 border-t border-rule-night pt-6">
              <BisectBar shown={medium} />
            </div>

            <div className="mt-10">
              <PillLink href={APP_URL} variant="signal">
                Enter the Explorer
              </PillLink>
              <p className="mt-3 text-[13.5px] text-fog">Open the full evidence pack.</p>
            </div>
          </div>

          <figcaption className="col-span-12 mt-16 border-t border-rule-night pt-6 text-[13.5px] leading-[1.55] text-fog md:mt-20">
            <p className="max-w-[110ch]">{METHOD_NOTE}</p>
          </figcaption>
        </figure>
      </Container>
    </Section>
  );
}
