"use client";
import { type CSSProperties, type ReactNode, type RefObject, useCallback, useEffect, useRef } from "react";
import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import Callout from "@/components/layers/Callout";
import Plate, { FOG, HALF, LINE, SIDE_X, THICKNESS } from "@/components/layers/Plate";
import AutoProtect from "@/components/layers/plates/AutoProtect";
import DriftAlarm from "@/components/layers/plates/DriftAlarm";
import Fingerprint from "@/components/layers/plates/Fingerprint";
import FlightRecorder, { placeFlowDots } from "@/components/layers/plates/FlightRecorder";
import ReplayLab from "@/components/layers/plates/ReplayLab";
import RootCause from "@/components/layers/plates/RootCause";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import { calloutVisibility, drawingOpacity, plateOffsets } from "@/lib/iso";
import { progressInRange } from "@/lib/scroll";

const COUNT = 6;
/** SPEC §3.6: compressed plates sit 8 units apart (centre gap = thickness + 8). */
const COMPRESSED_GAP = THICKNESS + 8;
const EXPANDED_GAP = 96;
/** Top of the top plate to bottom of the bottom plate, fully separated. */
const SPAN = (COUNT - 1) * EXPANDED_GAP + 2 * HALF + THICKNESS;
const LEADER = 80;
const REACH = SIDE_X + LEADER;
const AXIS_EXT = 50;
const VBW = Math.ceil(2 * REACH + 8);
const VBH = SPAN + 2 * AXIS_EXT;
const DESKTOP_QUERY = "(min-width: 1024px)";

type FlowRef = RefObject<(SVGCircleElement | null)[]>;

const LAYERS: { name: string; line: string; drawing: (flowRef?: FlowRef) => ReactNode }[] = [
  {
    name: "Flight Recorder",
    line: "One line to record every session. Keys stay in memory; PII becomes consistent tokens.",
    drawing: (flowRef) => <FlightRecorder dotsRef={flowRef} />,
  },
  {
    name: "Behaviour Fingerprint",
    line: "A numeric fingerprint of what the agent does, never what it says.",
    drawing: () => <Fingerprint />,
  },
  {
    name: "Drift Alarm",
    line: "Hourly canaries and calibrated statistics. It alarms only above the noise floor.",
    drawing: () => <DriftAlarm />,
  },
  {
    name: "Replay & Attack Lab",
    line: "Replay real sessions on any model. Write tools never run live.",
    drawing: () => <ReplayLab />,
  },
  {
    name: "Root Cause",
    line: "Bisect the stack to a cause, then sign the evidence.",
    drawing: () => <RootCause />,
  },
  {
    name: "Auto-Protect",
    line: "Go/no-go certificates, CI gates and automatic failover.",
    drawing: () => <AutoProtect />,
  },
];

/** Final (exploded) offsets: also the server/no-JS/mobile/reduced-motion state. */
const FINAL = offsetsAt(1);

function offsetsAt(p: number) {
  // Centre the visible extent [-HALF, HALF + THICKNESS] of the stack on 0.
  return plateOffsets(p, COUNT, COMPRESSED_GAP, EXPANDED_GAP).map((o) => o - THICKNESS / 2);
}

const side = (i: number) => (i % 2 === 0 ? "left" : "right");

/** SPEC §3.6 — six isometric plates that separate on scroll, with leader-line callouts. */
export default function Layers() {
  const trackRef = useRef<HTMLDivElement>(null);
  const plateRefs = useRef<(SVGGElement | null)[]>([]);
  const drawingRefs = useRef<(SVGGElement | null)[]>([]);
  const leaderRefs = useRef<(SVGPathElement | null)[]>([]);
  const arrowRefs = useRef<(SVGPathElement | null)[]>([]);
  const calloutRefs = useRef<(HTMLLIElement | null)[]>([]);
  const railRefs = useRef<(SVGLineElement | null)[]>([]);
  const flowRef = useRef<(SVGCircleElement | null)[]>([]);
  const { subscribe } = useScrollProgress(trackRef);
  const reducedMotion = useReducedMotion();
  const isDesktop = useMediaQuery(DESKTOP_QUERY);

  const apply = useCallback((p: number) => {
    const offs = offsetsAt(p);
    for (let i = 0; i < COUNT; i++) {
      const y = offs[i].toFixed(2);
      plateRefs.current[i]?.setAttribute("transform", `translate(0 ${y})`);
      const d = drawingRefs.current[i];
      if (d) d.style.opacity = drawingOpacity(p, i, COUNT).toFixed(3);
      const v = calloutVisibility(p, i, COUNT);
      const draw = progressInRange(v, 0.25, 1);
      const li = calloutRefs.current[i];
      if (li) {
        li.style.setProperty("--y", y);
        li.style.setProperty("--o", progressInRange(v, 0, 0.5).toFixed(3));
      }
      const leader = leaderRefs.current[i];
      if (leader) leader.style.strokeDashoffset = (LEADER * (1 - draw)).toFixed(2);
      const arrow = arrowRefs.current[i];
      if (arrow) arrow.style.opacity = progressInRange(draw, 0.9, 1).toFixed(3);
    }
    for (const rail of railRefs.current) {
      rail?.setAttribute("y1", offs[0].toFixed(2));
      rail?.setAttribute("y2", offs[COUNT - 1].toFixed(2));
    }
    placeFlowDots(flowRef.current, 0.35 + p * 2);
  }, []);

  useEffect(() => {
    if (!isDesktop || reducedMotion) {
      apply(1);
      return;
    }
    return subscribe(apply);
  }, [apply, subscribe, isDesktop, reducedMotion]);

  const rigVars = { "--reach": REACH, "--vbw": VBW, "--vbh": VBH, "--span": SPAN } as CSSProperties;

  return (
    <Section id="layers" className="pt-24 pb-24 md:pt-40 md:pb-40 lg:pb-0">
      <Container>
        <div className="col-span-12 text-center">
          <RevealHeading>Record. Fingerprint. Alarm. Replay. Prove. Protect.</RevealHeading>
          <p className="mx-auto mt-6 max-w-[70ch] text-[17px] leading-[1.55] text-fog">
            Six layers behind one URL. Only the first touches live traffic, and it fails open.
          </p>
        </div>
      </Container>

      <div ref={trackRef} className="layers-track">
        <div className="layers-stage">
          <div className="layers-rig" style={rigVars}>
            <svg
              className="layers-stack"
              viewBox={`${-VBW / 2} ${-VBH / 2} ${VBW} ${VBH}`}
              aria-hidden="true"
              focusable="false"
            >
              <line
                x1={0}
                y1={-VBH / 2 + 4}
                x2={0}
                y2={VBH / 2 - 4}
                stroke={FOG}
                strokeWidth={1}
                strokeOpacity={0.7}
                strokeDasharray="10 4 1.5 4"
              />
              {[-SIDE_X, SIDE_X].map((x, k) => (
                <line
                  key={x}
                  ref={(el) => {
                    railRefs.current[k] = el;
                  }}
                  x1={x}
                  x2={x}
                  y1={FINAL[0]}
                  y2={FINAL[COUNT - 1]}
                  stroke={FOG}
                  strokeWidth={0.75}
                  strokeOpacity={0.45}
                />
              ))}
              {/* Bottom plate first, so upper plates occlude the ones beneath. */}
              {LAYERS.map((layer, i) => ({ layer, i }))
                .reverse()
                .map(({ layer, i }) => {
                  const s = side(i) === "left" ? -1 : 1;
                  return (
                    <g
                      key={layer.name}
                      ref={(el) => {
                        plateRefs.current[i] = el;
                      }}
                      transform={`translate(0 ${FINAL[i]})`}
                    >
                      <Plate
                        drawingRef={(el) => {
                          drawingRefs.current[i] = el;
                        }}
                      >
                        {layer.drawing(i === 0 ? flowRef : undefined)}
                      </Plate>
                      <g className="layers-leader">
                        <path
                          ref={(el) => {
                            leaderRefs.current[i] = el;
                          }}
                          d={`M${s * REACH},0H${s * (SIDE_X + 3)}`}
                          fill="none"
                          stroke={FOG}
                          strokeWidth={1}
                          strokeDasharray={`${LEADER} ${LEADER}`}
                          style={{ strokeDashoffset: 0 }}
                        />
                        <path
                          ref={(el) => {
                            arrowRefs.current[i] = el;
                          }}
                          d={`M${s * (SIDE_X + 1.5)},0L${s * (SIDE_X + 7)},-2.6L${s * (SIDE_X + 7)},2.6Z`}
                          fill={LINE}
                        />
                      </g>
                    </g>
                  );
                })}
            </svg>

            <ol className="layers-callouts">
              {LAYERS.map((layer, i) => (
                <Callout
                  key={layer.name}
                  index={i}
                  name={layer.name}
                  line={layer.line}
                  side={side(i)}
                  drawing={layer.drawing()}
                  style={{ "--y": FINAL[i].toFixed(2), "--o": 1 } as CSSProperties}
                  itemRef={(el) => {
                    calloutRefs.current[i] = el;
                  }}
                />
              ))}
            </ol>
          </div>
        </div>
      </div>
    </Section>
  );
}
