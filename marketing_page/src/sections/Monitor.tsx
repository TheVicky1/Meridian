"use client";
import { useCallback, useRef, useState } from "react";
import Container from "@/components/Container";
import PauseButton from "@/components/PauseButton";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import FindingsLog, { type FindingsLogApi } from "@/components/monitor/FindingsLog";
import LaneCanvas, { LABEL_GUTTER, LANE_PAD_Y, SCANNER_AT } from "@/components/monitor/LaneCanvas";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { LANES } from "@/lib/monitor";

/** SPEC §3.5 — six live agent lanes measured against the meridian. */
export default function Monitor() {
  const reducedMotion = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const logApi = useRef<FindingsLogApi | null>(null);
  // One clock: the canvas advances it, the log follows.
  const onClock = useCallback((t: number) => logApi.current?.advance(t), []);

  return (
    <Section id="monitor" className="overflow-clip py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading className="text-paper">Caught in the hour, not after 6,852 sessions.</RevealHeading>
        </div>

        <div className="col-span-12 mt-14 grid grid-cols-1 gap-x-6 gap-y-12 md:mt-20 lg:grid-cols-12">
          <div className="relative h-[264px] md:h-[408px] lg:col-span-8">
            <LaneCanvas
              paused={paused}
              reducedMotion={reducedMotion}
              onClock={onClock}
              onRunning={setRunning}
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-2 bottom-2 w-[24px] -translate-x-1/2 rounded-full border border-paper/20 bg-white/[0.04] shadow-[inset_0_0_12px_rgba(255,255,255,0.06)] backdrop-blur-[8px]"
              style={{ left: `${SCANNER_AT * 100}%` }}
            />
            <ul
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col"
              style={{ paddingTop: LANE_PAD_Y, paddingBottom: LANE_PAD_Y }}
            >
              {LANES.map((name, i) => (
                <li
                  key={name}
                  className={`relative flex-1 ${i >= 4 ? "hidden md:block" : ""}`}
                >
                  <span
                    className="absolute left-0 top-1/2 -translate-y-[calc(50%+18px)] font-mono text-[12px] leading-[16px] text-fog md:-translate-y-1/2"
                    style={{ maxWidth: LABEL_GUTTER - 12 }}
                  >
                    {name}
                  </span>
                </li>
              ))}
            </ul>
            {!reducedMotion && (
              <PauseButton
                label="monitor animation"
                paused={paused}
                onToggle={() => setPaused((v) => !v)}
                className="absolute -bottom-10 -right-2.5 md:-bottom-11"
              />
            )}
          </div>

          <div className="h-[408px] lg:col-span-4">
            <FindingsLog apiRef={logApi} live={running} reducedMotion={reducedMotion} />
          </div>
        </div>

        {/* Proxy overhead is stated once, in Integrate; this row keeps the outcome. */}
        <div className="col-span-12 mt-14 border-t border-rule-night pt-5 text-[13.5px] text-fog md:mt-16">
          <p>
            Silent drifts that reached customers: <span className="font-mono text-paper">0</span>
          </p>
        </div>
      </Container>
      <p className="sr-only">
        Animation: six agent lanes, refund-bot-prod, code-fixer-v2, support-triage, claims-intake,
        sdr-outreach and docs-agent, stream their tool calls as tick marks through a fixed yellow
        reference line. Calls turn from grey to white as they are measured; drifted sessions turn
        red at the line. A findings log beside it adds a row every few seconds, such as silent drift
        detected on code-fixer-v2 at 99.2 percent confidence.
      </p>
    </Section>
  );
}
