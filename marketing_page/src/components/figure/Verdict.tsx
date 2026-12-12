import PillLink from "@/components/PillLink";
import { APP_URL } from "@/lib/config";
import { CAUSE, type Effort, VERDICT } from "@/lib/figureData";

/**
 * Verdict: a calm "No drift" on high; on medium the drift, its confidence and its
 * cause. Both states share one grid cell, so the height never shifts.
 */
export default function Verdict({ effort }: { effort: Effort }) {
  const medium = effort === "medium";
  return (
    <div>
      <div className="verdict-stack" aria-live="polite">
        <div className="verdict-state" data-shown={!medium || undefined} aria-hidden={medium}>
          <p className="verdict-status" data-effort="high">
            <span className="verdict-mark" />
            <span>No drift</span>
          </p>
        </div>
        <div className="verdict-state" data-shown={medium || undefined} aria-hidden={!medium}>
          <p className="verdict-status" data-effort="medium">
            <span className="verdict-mark" />
            <span>{VERDICT.text}</span>
          </p>
          <p className="mt-3 font-mono text-[13px] text-fog">{VERDICT.confidence}</p>
          <p className="mt-10 text-[14px] text-fog">
            Cause: <span className="font-mono text-paper">{CAUSE.key}</span>{" "}
            <span className="font-mono text-paper">{CAUSE.v}%</span>
          </p>
          <div className="cause-bar mt-4" aria-hidden>
            <span className="cause-seg bg-signal" style={{ flexGrow: CAUSE.v }} />
            <span className="cause-seg bg-fog/40" style={{ flexGrow: 100 - CAUSE.v }} />
          </div>
        </div>
      </div>
      <div className="mt-12">
        <PillLink href={APP_URL} variant="signal">
          Enter the Explorer
        </PillLink>
      </div>
    </div>
  );
}
