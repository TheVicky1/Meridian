import { isoProject } from "@/lib/iso";
import { FOG, LINE, INV_ISO, NIGHT } from "../Plate";

/** Mock-ladder fidelity per rung: exact → normalised → nearest → simulated → stop. */
const RUNGS = ["1.0", "0.9", "0.75", "0.5", "0"];
const RAIL_A = -4;
const RAIL_B = 26;
const RUNG_X = [-54, -28, -2, 24, 50];
const MONO = { fontFamily: "var(--font-mono), ui-monospace, monospace" } as const;

/** Padlock base point (flat units), drawn upright in screen space. */
const LOCK = isoProject(48, -46);

/** Layer 3 — a 5-rung replay ladder with fidelity labels and a write-safety padlock. */
export default function ReplayLab() {
  return (
    <>
      <line x1={-64} y1={RAIL_A} x2={60} y2={RAIL_A} stroke={LINE} strokeWidth={1.25} />
      <line x1={-64} y1={RAIL_B} x2={60} y2={RAIL_B} stroke={LINE} strokeWidth={1.25} />
      {RUNG_X.map((x, k) => (
        <g key={x}>
          <line x1={x} y1={RAIL_A} x2={x} y2={RAIL_B} stroke={LINE} strokeWidth={k === 4 ? 0.8 : 1.25} strokeDasharray={k === 4 ? "2 2" : undefined} />
          <text x={x} y={RAIL_B + 12} textAnchor="middle" fontSize={8} fill={FOG} style={MONO}>
            {RUNGS[k]}
          </text>
        </g>
      ))}
      <circle cx={RUNG_X[0]} cy={(RAIL_A + RAIL_B) / 2} r={2.4} fill={LINE} />
      <g transform={INV_ISO}>
        <g transform={`translate(${LOCK.x.toFixed(2)} ${LOCK.y.toFixed(2)})`}>
          <ellipse cx={0} cy={0} rx={11} ry={3.2} fill={FOG} fillOpacity={0.14} />
          <path d="M-5,-15V-20A5,5 0 0 1 5,-20V-15" fill="none" stroke={LINE} strokeWidth={1.25} />
          <rect x={-8} y={-15} width={16} height={14} rx={2} fill={NIGHT} stroke={LINE} strokeWidth={1.25} />
          <circle cx={0} cy={-9.5} r={1.6} fill={LINE} />
          <line x1={0} y1={-9} x2={0} y2={-5} stroke={LINE} strokeWidth={1.1} />
        </g>
      </g>
    </>
  );
}
