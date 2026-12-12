import type { RefObject } from "react";
import { isoProject } from "@/lib/iso";
import { FOG, LINE, INV_ISO, NIGHT, SURFACE } from "../Plate";

/** Cassette footprint on the plate (flat units) and its height. */
const CX0 = 18;
const CX1 = 60;
const CY0 = -60;
const CY1 = -30;
const CR = 4;
const LIFT = 6;
const CASSETTE = `M${CX0 + CR},${CY0}H${CX1 - CR}A${CR},${CR} 0 0 1 ${CX1},${CY0 + CR}V${CY1 - CR}A${CR},${CR} 0 0 1 ${CX1 - CR},${CY1}H${CX0 + CR}A${CR},${CR} 0 0 1 ${CX0},${CY1 - CR}V${CY0 + CR}A${CR},${CR} 0 0 1 ${CX0 + CR},${CY0}Z`;
const EDGE_L = isoProject(CX0 + CR, CY1 - CR);
const EDGE_R = isoProject(CX1 - CR, CY0 + CR);
const BULGE = CR * Math.SQRT2 * Math.cos(Math.PI / 6);

/** Session path: from the open plate into the cassette's inlet (cubic Bézier). */
const P0: [number, number] = [-60, 50];
const P1: [number, number] = [-18, 54];
const P2: [number, number] = [-10, -40];
const P3: [number, number] = [CX0 - 1, -45];
const FLOW = `M${P0}C${P1} ${P2} ${P3}`;

function bezier(t: number): [number, number] {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  return [a * P0[0] + b * P1[0] + c * P2[0] + d * P3[0], a * P0[1] + b * P1[1] + c * P2[1] + d * P3[1]];
}

export const FLOW_DOTS = 3;

/** Position of flowing dot `i` at `phase` (any real; wraps). */
export function flowDot(i: number, phase: number) {
  const t = (((i / FLOW_DOTS + phase) % 1) + 1) % 1;
  const [x, y] = bezier(t);
  return { x, y, opacity: Math.min(1, t * 8, (1 - t) * 8) };
}

/** Move the flowing session dots (imperative; called per scroll frame). */
export function placeFlowDots(dots: (SVGCircleElement | null)[], phase: number) {
  dots.forEach((el, i) => {
    if (!el) return;
    const d = flowDot(i, phase);
    el.setAttribute("cx", d.x.toFixed(2));
    el.setAttribute("cy", d.y.toFixed(2));
    el.style.opacity = d.opacity.toFixed(3);
  });
}

const GRID: [number, number][] = [];
for (let y = -60; y <= 60; y += 10) {
  for (let x = -60; x <= 60; x += 10) {
    if (x > CX0 - 8 && y < CY1 + 8) continue; // clear the cassette's footprint
    GRID.push([x, y]);
  }
}

const REELS: [number, number][] = [
  [30, -45],
  [48, -45],
];

/** Layer 0 — dot grid, a raised cassette with two reels, sessions flowing in. */
export default function FlightRecorder({
  dotsRef,
  phase = 0.35,
}: {
  dotsRef?: RefObject<(SVGCircleElement | null)[]>;
  phase?: number;
}) {
  return (
    <>
      {GRID.map(([x, y]) => (
        <circle key={`${x},${y}`} cx={x} cy={y} r={0.85} fill={FOG} fillOpacity={0.55} />
      ))}
      <path d={FLOW} fill="none" stroke={FOG} strokeWidth={0.9} strokeDasharray="2 3" />
      {Array.from({ length: FLOW_DOTS }, (_, i) => {
        const d = flowDot(i, phase);
        return (
          <circle
            key={i}
            ref={(el) => {
              if (dotsRef) dotsRef.current[i] = el;
            }}
            cx={d.x}
            cy={d.y}
            r={2.6}
            fill={LINE}
            style={{ opacity: d.opacity }}
          />
        );
      })}
      <Cassette />
    </>
  );
}

/**
 * Raised cassette. Inside the iso group a screen-space lift of d is a flat move
 * of (−d, −d), so the top face is the footprint translated by (−LIFT, −LIFT).
 */
function Cassette() {
  const slices = Array.from({ length: LIFT - 1 }, (_, k) => k + 1);
  return (
    <g>
      <path d={CASSETTE} fill={SURFACE} stroke={LINE} strokeWidth={1} />
      {slices.map((s) => (
        <path key={s} d={CASSETTE} transform={`translate(${-s} ${-s})`} fill={SURFACE} />
      ))}
      <CassetteSides />
      <g transform={`translate(${-LIFT} ${-LIFT})`}>
        <path d={CASSETTE} fill={NIGHT} stroke={LINE} strokeWidth={1} />
        <rect x={23} y={-52} width={32} height={14} rx={3} fill="none" stroke={FOG} strokeWidth={0.7} />
        {REELS.map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r={5.5} fill={NIGHT} stroke={LINE} strokeWidth={0.9} />
            <circle cx={x} cy={y} r={1.8} fill="none" stroke={LINE} strokeWidth={0.8} />
          </g>
        ))}
        <line x1={30} y1={-39.5} x2={48} y2={-39.5} stroke={LINE} strokeWidth={0.8} />
      </g>
    </g>
  );
}

/** Vertical edges at the cassette's screen-left and screen-right extremes. */
function CassetteSides() {
  return (
    <g transform={INV_ISO}>
      <line x1={EDGE_L.x - BULGE} y1={EDGE_L.y} x2={EDGE_L.x - BULGE} y2={EDGE_L.y - LIFT} stroke={LINE} strokeWidth={1} />
      <line x1={EDGE_R.x + BULGE} y1={EDGE_R.y} x2={EDGE_R.x + BULGE} y2={EDGE_R.y - LIFT} stroke={LINE} strokeWidth={1} />
    </g>
  );
}
