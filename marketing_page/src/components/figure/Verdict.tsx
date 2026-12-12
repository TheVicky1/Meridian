import PillLink from "@/components/PillLink";
import { APP_URL } from "@/lib/config";
import { BISECT, type Effort, VERDICT } from "@/lib/figureData";

/** Fog tints on night for the non-effort segments (model, prompt, tools). */
const TINTS = ["", "62%", "46%", "34%"];
const swatch = (k: number) =>
  k === 0
    ? "var(--color-signal)"
    : `color-mix(in srgb, var(--color-fog) ${TINTS[k]}, var(--color-night))`;

/** One state of the strip; both states share a grid cell so the height never shifts. */
function State({ effort, shown }: { effort: Effort; shown: boolean }) {
  const medium = effort === "medium";
  const v = VERDICT[effort];
  return (
    <div className="verdict-state" data-shown={shown || undefined} aria-hidden={!shown}>
      <p className="verdict-status" data-effort={effort}>
        <span className="verdict-mark" />
        <span>{v.text}</span>
      </p>
      <p className="mt-2 font-mono text-[13px] text-fog">{v.stats}</p>

      <div className="mt-7 border-t border-rule-night pt-6">
        <p className="flex flex-wrap items-baseline gap-x-3 text-[13.5px] text-fog">
          Cause
          {medium ? (
            <span className="font-mono text-[15px] text-paper">thinking_effort</span>
          ) : (
            <span className="font-mono text-[15px] text-fog">none</span>
          )}
        </p>
        <div className="attr-bar mt-4" data-shown={medium || undefined}>
          {BISECT.map((s, k) => (
            <span key={s.key} className="attr-seg" style={{ flexGrow: s.v, background: swatch(k) }} />
          ))}
        </div>
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[12.5px] leading-5">
          {medium ? (
            BISECT.map((s, k) => (
              <li key={s.key} className={`flex items-center gap-1.5 ${k === 0 ? "text-paper" : "text-fog"}`}>
                <span className="size-2" style={{ background: swatch(k) }} />
                {s.key} {s.v}%
              </li>
            ))
          ) : (
            <li className="text-fog">nothing to attribute</li>
          )}
        </ul>
      </div>
    </div>
  );
}

/** Verdict and cause: "No drift" on high; drift, confidence and attribution on medium. */
export default function Verdict({ effort }: { effort: Effort }) {
  return (
    <div>
      <p className="text-[13.5px] text-fog">Verdict</p>
      <div className="verdict-stack mt-5" aria-live="polite">
        <State effort="high" shown={effort === "high"} />
        <State effort="medium" shown={effort === "medium"} />
      </div>
      <div className="mt-8">
        <PillLink href={APP_URL} variant="signal">
          Enter the Explorer
        </PillLink>
      </div>
    </div>
  );
}
