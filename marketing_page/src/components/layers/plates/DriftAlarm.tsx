import { DRIFT, FOG, LINE, SIGNAL } from "../Plate";

/** Time runs along x; the noise band is centred on the baseline at y = 22. */
const X0 = -62;
const X1 = 62;
const BASE = 22;
const BAND = 10;
const EXIT_X = 34;
const PEAK = BASE - BAND - 16;

// Deterministic in-band jitter, then one excursion above the band.
const TRACE: [number, number][] = [];
for (let x = X0; x <= X1; x += 4) {
  const n = Math.sin(x * 0.61) * 0.55 + Math.sin(x * 1.73 + 1.3) * 0.35;
  let y = BASE + n * (BAND - 2.5);
  const d = Math.abs(x - EXIT_X);
  if (d < 12) y = Math.min(y, PEAK + (d / 12) ** 1.6 * (BASE - PEAK));
  TRACE.push([x, +y.toFixed(2)]);
}
const TRACE_D = TRACE.map(([x, y], k) => `${k ? "L" : "M"}${x},${y}`).join("");
const BAND_D = `M${X0},${BASE - BAND}H${X1}V${BASE + BAND}H${X0}Z`;

/** Layer 2 — a noise band, a trace that stays inside, then exits above it once. */
export default function DriftAlarm() {
  return (
    <>
      <path d={BAND_D} fill={FOG} fillOpacity={0.12} />
      <line x1={X0} y1={BASE - BAND} x2={X1} y2={BASE - BAND} stroke={FOG} strokeWidth={0.6} strokeDasharray="2 2" />
      <line x1={X0} y1={BASE + BAND} x2={X1} y2={BASE + BAND} stroke={FOG} strokeWidth={0.6} strokeDasharray="2 2" />
      <line x1={X0} y1={BASE} x2={X1} y2={BASE} stroke={SIGNAL} strokeWidth={2.2} />
      {[-60, -40, -20, 0, 20, 40, 60].map((x) => (
        <line key={x} x1={x} y1={BASE + BAND + 6} x2={x} y2={BASE + BAND + 10} stroke={FOG} strokeWidth={0.7} />
      ))}
      <line x1={X0} y1={BASE + BAND + 6} x2={X1} y2={BASE + BAND + 6} stroke={FOG} strokeWidth={0.7} />
      <path d={TRACE_D} fill="none" stroke={LINE} strokeWidth={1.25} strokeLinejoin="round" />
      <line x1={EXIT_X} y1={PEAK} x2={EXIT_X} y2={BASE - BAND} stroke={DRIFT} strokeWidth={0.8} strokeDasharray="1.5 1.5" />
      <circle cx={EXIT_X} cy={PEAK} r={3.2} fill={DRIFT} />
    </>
  );
}
