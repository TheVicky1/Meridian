"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { SessionDetail } from "@/lib/api";
import type { AlarmRow } from "@/lib/data";
import { fixed, longTime, parseTs, shortId } from "@/lib/format";
import { STATUS_LABEL, severityLabel } from "./alarmUtil";

type Event = {
  at: string | null;
  text: ReactNode;
  sub?: ReactNode;
  loading?: boolean;
};

export function AlarmTimeline({
  alarm,
  sessions,
}: {
  alarm: AlarmRow;
  sessions: (SessionDetail | null)[] | undefined;
}) {
  const ids = alarm.evidence_pack.sample_cassette_ids || [];
  const byId = new Map(
    (sessions || [])
      .filter((s): s is SessionDetail => !!s)
      .map((s) => [s.id, s]),
  );

  const events: Event[] = ids.map((id) => ({
    at: byId.get(id)?.created_at ?? null,
    text: (
      <>
        Session{" "}
        <Link
          href={`/sessions/${id}`}
          className="mono"
          style={{
            textDecoration: "underline",
            textDecorationColor: "var(--rule)",
          }}
        >
          {shortId(id)}
        </Link>{" "}
        recorded
      </>
    ),
    sub: "One of the drifted sessions in the evidence pack",
    loading: sessions === undefined,
  }));
  events.push({
    at: alarm.started_at,
    text: "Alarm raised",
    sub: `${severityLabel(alarm.severity)} · confidence ${fixed(alarm.confidence_pct, 1)}% · e-value ${fixed(alarm.e_value, 1)}`,
  });
  events.sort(
    (a, b) =>
      (parseTs(a.at)?.getTime() ?? Infinity) -
      (parseTs(b.at)?.getTime() ?? Infinity),
  );
  events.push({
    at: null,
    text:
      alarm.status === "open"
        ? "Still open"
        : `Now ${STATUS_LABEL[alarm.status].toLowerCase()}`,
    sub: "Meridian does not record when the status changed",
  });

  return (
    <>
      <div className="sh" style={{ marginTop: 32 }}>
        <b>Timeline</b>
      </div>
      <p className="cap">
        What Meridian recorded about this alarm, oldest first. Times are UTC.
      </p>
      <div style={{ maxWidth: "var(--block)" }}>
        {events.map((e, i) => (
          <div
            key={i}
            style={{
              display: "grid",
              gridTemplateColumns: "160px 1fr",
              gap: 24,
              padding: "12px 0",
              borderBottom:
                i < events.length - 1 ? "1px solid var(--line)" : "none",
            }}
          >
            <span className="fog s13 tn" style={{ lineHeight: "22px" }}>
              {e.at ? longTime(e.at) : e.loading ? "…" : "—"}
            </span>
            <div>
              <div>{e.text}</div>
              {e.sub && <div className="fog s13">{e.sub}</div>}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
