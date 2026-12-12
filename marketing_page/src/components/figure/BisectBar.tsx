import { BISECT } from "@/lib/figureData";

/** Fog tints on night for the non-effort segments (model, prompt, tools): 60 / 48 / 40%. */
const TINTS = ["", "60%", "48%", "40%"];

const swatch = (k: number) =>
  k === 0
    ? { background: "var(--color-signal)" }
    : { background: `color-mix(in srgb, var(--color-fog) ${TINTS[k]}, var(--color-night))` };

/** Stack-bisect attribution: a 100% bar that grows in when `shown` (SPEC §3.7). */
export default function BisectBar({ shown }: { shown: boolean }) {
  return (
    <div className="bisect" data-shown={shown || undefined} aria-hidden={!shown}>
      <div className="bisect-bar">
        {BISECT.map((s, k) => (
          <span key={s.key} className="bisect-seg" style={{ flexGrow: s.v, ...swatch(k) }} />
        ))}
      </div>
      <ul className="bisect-labels font-mono">
        {BISECT.map((s, k) => (
          <li key={s.key}>
            <span className="bisect-swatch" style={swatch(k)} aria-hidden />
            {s.key} {s.v}
          </li>
        ))}
      </ul>
    </div>
  );
}
