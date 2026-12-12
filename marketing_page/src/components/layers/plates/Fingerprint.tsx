import { FOG, LINE, SIGNAL } from "../Plate";

const CX = 6;
const CY = 6;
const R = 54;
/** Recorded baseline vs. today's behaviour on the eight fingerprint axes. */
const BASELINE = [0.82, 0.6, 0.88, 0.52, 0.74, 0.86, 0.58, 0.7];
const LIVE = [0.86, 0.55, 0.92, 0.47, 0.78, 0.8, 0.62, 0.66];

function point(k: number, v: number): [number, number] {
  const a = (k / 8) * Math.PI * 2 - Math.PI / 4;
  return [+(CX + Math.cos(a) * R * v).toFixed(2), +(CY + Math.sin(a) * R * v).toFixed(2)];
}
const poly = (vals: number[]) => vals.map((v, k) => point(k, v).join(",")).join(" ");
const ring = (v: number) => poly(Array(8).fill(v));

/** Layer 1 — an 8-axis radar: paper fingerprint over a signal baseline. */
export default function Fingerprint() {
  return (
    <>
      {[1 / 3, 2 / 3, 1].map((v) => (
        <polygon key={v} points={ring(v)} fill="none" stroke={FOG} strokeWidth={0.6} strokeOpacity={0.55} />
      ))}
      {BASELINE.map((_, k) => {
        const [x, y] = point(k, 1);
        return <line key={k} x1={CX} y1={CY} x2={x} y2={y} stroke={FOG} strokeWidth={0.6} strokeOpacity={0.55} />;
      })}
      <polygon points={poly(BASELINE)} fill="none" stroke={SIGNAL} strokeWidth={3.2} strokeLinejoin="round" />
      <polygon points={poly(LIVE)} fill={LINE} fillOpacity={0.06} stroke={LINE} strokeWidth={1.25} strokeLinejoin="round" />
      {LIVE.map((v, k) => {
        const [x, y] = point(k, v);
        return <circle key={k} cx={x} cy={y} r={1.7} fill={LINE} />;
      })}
      <circle cx={CX} cy={CY} r={1.4} fill={LINE} />
    </>
  );
}
