"use client";

import { useParams, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  Button,
  CenterEmpty,
  Detail,
  DetailHeader,
  ErrorNote,
  Nums,
  Sep,
  SkeletonRows,
  Status,
  Tabs,
  Tip,
  WriteButton,
} from "@/components/ui";
import { getSession } from "@/lib/api";
import { useAgents, useAllAlarms, type AlarmRow } from "@/lib/data";
import { clockUtc, fixed, longTime, parseTs, shortId } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { AlarmCause } from "../AlarmCause";
import { AlarmOverview } from "../AlarmOverview";
import { AlarmTimeline } from "../AlarmTimeline";
import { STATUS_LABEL, severityLabel, useAlarmStatus } from "../alarmUtil";
import { DispatchMenu } from "../DispatchMenu";

const TABS = ["overview", "cause", "timeline"] as const;
type Tab = (typeof TABS)[number];

/** The drifted sessions sampled into the evidence pack, read for their real timestamps. */
function useEvidenceSessions(alarm?: AlarmRow) {
  const ids = alarm?.evidence_pack.sample_cassette_ids || [];
  return useQuery(
    alarm ? `alarmsessions:${alarm.id}` : null,
    () => Promise.all(ids.map((id) => getSession(id).catch(() => null))),
    {
      staleMs: 300_000,
    },
  );
}

function Actions({ alarm }: { alarm: AlarmRow }) {
  const { change, pending } = useAlarmStatus();
  const to = (s: AlarmRow["status"]) => () => void change(alarm, s);
  return (
    <>
      <DispatchMenu alarm={alarm} />
      {alarm.status === "open" && (
        <>
          <WriteButton disabled={pending} onClick={to("resolved")}>
            Resolve
          </WriteButton>
          <WriteButton
            variant="primary"
            disabled={pending}
            onClick={to("acknowledged")}
          >
            Acknowledge
          </WriteButton>
        </>
      )}
      {alarm.status === "acknowledged" && (
        <>
          <WriteButton disabled={pending} onClick={to("open")}>
            Reopen
          </WriteButton>
          <WriteButton variant="primary" disabled={pending} onClick={to("resolved")}>
            Resolve
          </WriteButton>
        </>
      )}
      {alarm.status === "resolved" && (
        <WriteButton disabled={pending} onClick={to("open")}>
          Reopen
        </WriteButton>
      )}
    </>
  );
}

function AlarmDetail() {
  const { id } = useParams<{ id: string }>();
  const search = useSearchParams();
  const tab: Tab = (TABS as readonly string[]).includes(search.get("tab") || "")
    ? (search.get("tab") as Tab)
    : "overview";
  const agentsQ = useAgents();
  const alarmsQ = useAllAlarms(agentsQ.data);
  const alarm = alarmsQ.data?.find((a) => a.id === id);
  const sessionsQ = useEvidenceSessions(alarm);

  const error = agentsQ.error || alarmsQ.error;
  if (error)
    return (
      <Detail>
        <ErrorNote error={error} onRetry={() => alarmsQ.reload()} />
      </Detail>
    );
  if (!alarmsQ.data)
    return (
      <Detail>
        <SkeletonRows n={3} />
      </Detail>
    );
  if (!alarm)
    return (
      <CenterEmpty
        text="This alarm doesn’t exist any more."
        action={<Button href="/alarms">All alarms</Button>}
      />
    );

  const firstBad = (sessionsQ.data || [])
    .map((s) => s?.created_at)
    .filter((t): t is string => !!t)
    .sort(
      (a, b) => (parseTs(a)?.getTime() ?? 0) - (parseTs(b)?.getTime() ?? 0),
    )[0];

  return (
    <Detail>
      <DetailHeader
        crumb={
          <>
            Alarm <span className="mono">{shortId(alarm.id)}</span>
          </>
        }
        title={`Behaviour drift on ${alarm.agent.name}`}
        meta={
          <>
            <span
              style={{
                color: alarm.status === "open" ? "var(--paper)" : undefined,
              }}
            >
              <Status
                label={STATUS_LABEL[alarm.status]}
                bad={alarm.status === "open"}
              />
            </span>
            <Sep />
            {severityLabel(alarm.severity)}
            <Sep />
            started {longTime(alarm.started_at)}
          </>
        }
        actions={<Actions alarm={alarm} />}
      />
      <Nums
        items={[
          { label: "Confidence", value: `${fixed(alarm.confidence_pct, 1)}%` },
          {
            label: (
              <>
                e-value
                <Tip title="e-value">
                  A running score of evidence against “nothing changed”.
                  Meridian alarms when it passes 20, or when the p-value is
                  below 0.01.
                </Tip>
              </>
            ),
            value: fixed(alarm.e_value, 1),
          },
          {
            label: "p-value",
            value: alarm.p_value < 0.001 ? "<0.001" : fixed(alarm.p_value, 3),
          },
          {
            label: "First bad session",
            value: firstBad
              ? clockUtc(firstBad)
              : sessionsQ.loading
                ? "…"
                : "—",
          },
        ]}
      />
      <p className="fog s13" style={{ margin: "12px 0 0" }}>
        <span style={{ color: "var(--paper)" }}>e-value</span> is evidence that
        behaviour really changed: 1 means none, above 20 is strong.
      </p>
      <div className="dtabs" style={{ marginTop: 24 }}>
        <Tabs
          active={tab}
          items={[
            { key: "overview", label: "Overview", href: `/alarms/${alarm.id}` },
            {
              key: "cause",
              label: "Cause",
              href: `/alarms/${alarm.id}?tab=cause`,
            },
            {
              key: "timeline",
              label: "Timeline",
              href: `/alarms/${alarm.id}?tab=timeline`,
            },
          ]}
        />
      </div>
      {tab === "overview" && <AlarmOverview alarm={alarm} />}
      {tab === "cause" && <AlarmCause key={alarm.id} alarm={alarm} />}
      {tab === "timeline" && (
        <AlarmTimeline alarm={alarm} sessions={sessionsQ.data} />
      )}
    </Detail>
  );
}

export default function AlarmPage() {
  return (
    <Suspense>
      <AlarmDetail />
    </Suspense>
  );
}
