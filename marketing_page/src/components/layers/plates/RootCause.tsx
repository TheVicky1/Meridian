import { FOG, LINE, NIGHT, SIGNAL } from "../Plate";

/** Stack-bisect attribution, percent. */
const PARTS = [
  { key: "effort", v: 91 },
  { key: "model", v: 5 },
  { key: "prompt", v: 2 },
  { key: "tools", v: 2 },
];
const X0 = -60;
const W = 120;
const Y0 = 4;
const H = 16;
const MONO = { fontFamily: "var(--font-mono), ui-monospace, monospace" } as const;

const SEGS = PARTS.reduce<{ key: string; v: number; x: number; w: number }[]>((acc, p) => {
  const x = acc.length ? acc[acc.length - 1].x + acc[acc.length - 1].w : X0;
  acc.push({ ...p, x, w: (p.v / 100) * W });
  return acc;
}, []);

/** Layer 4 — stacked attribution bar: effort 91 · model 5 · prompt 2 · tools 2. */
export default function RootCause() {
  const [effort, ...rest] = SEGS;
  return (
    <>
      {SEGS.map((s, k) => (
        <rect
          key={s.key}
          x={s.x}
          y={Y0}
          width={s.w}
          height={H}
          fill={k === 0 ? SIGNAL : k === 1 ? FOG : "none"}
          fillOpacity={k === 1 ? 0.35 : 1}
          stroke={k === 0 ? SIGNAL : LINE}
          strokeWidth={k === 0 ? 1.25 : 0.8}
        />
      ))}
      <text x={effort.x + 5} y={Y0 + H / 2 + 2.8} fontSize={8} fill={NIGHT} style={MONO}>
        effort 91
      </text>
      {rest.map((s, k) => {
        const cx = s.x + s.w / 2;
        const row = Y0 + H + 10 + k * 11;
        return (
          <g key={s.key}>
            <polyline points={`${cx},${Y0 + H} ${cx},${row} ${30},${row}`} fill="none" stroke={FOG} strokeWidth={0.7} />
            <text x={27} y={row + 2.8} textAnchor="end" fontSize={8} fill={FOG} style={MONO}>
              {s.key} {s.v}
            </text>
          </g>
        );
      })}
      {[0, 50, 100].map((t) => (
        <line key={t} x1={X0 + (t / 100) * W} y1={Y0 - 3} x2={X0 + (t / 100) * W} y2={Y0 - 7} stroke={FOG} strokeWidth={0.7} />
      ))}
    </>
  );
}
