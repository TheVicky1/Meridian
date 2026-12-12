import type { ReactNode, Ref } from "react";
import { ISO_MATRIX, plateSideX } from "@/lib/iso";

/** Plate geometry in drawing units (flat plane: x, y ∈ [-HALF, HALF]). */
export const SIZE = 160;
export const HALF = SIZE / 2;
export const RADIUS = 16;
export const THICKNESS = 10;
/** Screen half-width of a projected plate: where leader lines land. */
export const SIDE_X = plateSideX(SIZE, RADIUS);
/** SVG transform that lays a flat drawing onto the plate plane. */
export const ISO = `matrix(${ISO_MATRIX.map((v) => +v.toFixed(6)).join(" ")})`;
/**
 * Inverse of ISO, so screen-space marks (true verticals, upright objects) can
 * sit inside an iso group. X = c(x − y), Y = (x + y)/2 ⇒ x = X/2c + Y, y = −X/2c + Y.
 */
const INV_A = +(0.5 / ISO_MATRIX[0]).toFixed(6);
export const INV_ISO = `matrix(${INV_A} ${-INV_A} 1 1 0 0)`;

/** Night line art: paper lines, fog secondary marks, faint dark surfaces. */
export const LINE = "#F5F4EF";
export const FOG = "#8C8B84";
export const NIGHT = "#050505";
export const SURFACE = "#0E0E0C";
/** The plate's top face: a touch above the surface so it reads as lit. */
export const FACE = "#121210";
export const SIGNAL = "#F5E614";
export const DRIFT = "#FF4A3D";
export const STROKE = 1.25;

/** Rounded square centred on the origin, as a path (flat coordinates). */
export function squarePath(half: number, r: number): string {
  const a = half - r;
  return (
    `M${-a},${-half}H${a}A${r},${r} 0 0 1 ${half},${-a}V${a}` +
    `A${r},${r} 0 0 1 ${a},${half}H${-a}A${r},${r} 0 0 1 ${-half},${a}` +
    `V${-a}A${r},${r} 0 0 1 ${-a},${-half}Z`
  );
}

const OUTER = squarePath(HALF, RADIUS);
const INSET = squarePath(HALF - 14, 10);
/** Screws sit between the outer edge and the inset, at the four corners. */
const SCREW = HALF - 10.5;
const SCREWS: [number, number][] = [
  [-SCREW, -SCREW],
  [SCREW, -SCREW],
  [SCREW, SCREW],
  [-SCREW, SCREW],
];
/** Fill slices that build the plate's thickness (bottom outline stays visible). */
const SLICES = Array.from({ length: THICKNESS - 1 }, (_, k) => THICKNESS - 1.5 - k);

/**
 * One isometric plate: rounded-rhombus top face with ~10-unit thickness, an
 * inset rule, four corner screw holes, and `children` drawn flat on the face
 * (wrapped in the iso transform). Origin = centre of the top face.
 */
export default function Plate({
  children,
  drawingRef,
  drawingOpacity = 1,
}: {
  children?: ReactNode;
  drawingRef?: Ref<SVGGElement>;
  drawingOpacity?: number;
}) {
  return (
    <g>
      <path
        d={OUTER}
        transform={`translate(0 ${THICKNESS}) ${ISO}`}
        fill={SURFACE}
        stroke={LINE}
        strokeWidth={STROKE}
      />
      {SLICES.map((t) => (
        <path key={t} d={OUTER} transform={`translate(0 ${t}) ${ISO}`} fill={SURFACE} />
      ))}
      <path
        d={OUTER}
        transform={`translate(0 3.5) ${ISO}`}
        fill="none"
        stroke={LINE}
        strokeWidth={0.6}
        strokeOpacity={0.45}
      />
      <line x1={-SIDE_X} y1={0} x2={-SIDE_X} y2={THICKNESS} stroke={LINE} strokeWidth={STROKE} />
      <line x1={SIDE_X} y1={0} x2={SIDE_X} y2={THICKNESS} stroke={LINE} strokeWidth={STROKE} />
      <g transform={ISO}>
        <path d={OUTER} fill={FACE} stroke={LINE} strokeWidth={STROKE} />
        <path d={INSET} fill="none" stroke={FOG} strokeWidth={0.75} strokeOpacity={0.5} />
        {SCREWS.map(([x, y]) => (
          <circle key={`${x},${y}`} cx={x} cy={y} r={2.1} fill={NIGHT} stroke={LINE} strokeWidth={0.9} />
        ))}
        <g ref={drawingRef} style={{ opacity: drawingOpacity }}>
          {children}
        </g>
      </g>
    </g>
  );
}
