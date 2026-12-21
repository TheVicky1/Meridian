"use client";

import { useParams, usePathname } from "next/navigation";
import { Fragment, useMemo } from "react";
import {
  ErrorNote,
  Group,
  ListPane,
  Row,
  SkeletonRows,
  Tabs,
  useToast,
} from "@/components/ui";
import { useAgents, useAllAlarms, type AlarmRow } from "@/lib/data";
import { fixed, shortTime, usd } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";
import { severityLabel, useAlarmStatus } from "./alarmUtil";
import { day, isPast, retirementSlug, useRetirements } from "./monitorData";

const GROUPS: { status: AlarmRow["status"]; label: string }[] = [
  { status: "open", label: "Open" },
  { status: "acknowledged", label: "Acknowledged" },
  { status: "resolved", label: "Resolved" },
];

type Item = { href: string; key: string; node: React.ReactNode };

export function AlarmsList() {
  const pathname = usePathname();
  const params = useParams<{ id?: string; agentId?: string }>();
  const onMonitors = pathname.startsWith("/alarms/monitors");
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const alarmsQ = useAllAlarms(agents);
  const retQ = useRetirements(agents);
  const status = useAlarmStatus();
  const toast = useToast();

  const alarms = alarmsQ.data;
  const selectedId = onMonitors ? params.agentId : params.id;

  const items = useMemo<Item[]>(() => {
    if (onMonitors) {
      const out: Item[] = [];
      if (agents?.length)
        out.push({
          href: "",
          key: "g-canary",
          node: <Group label="Canaries" count={agents.length} />,
        });
      for (const a of agents || []) {
        out.push({
          href: `/alarms/monitors/${a.id}`,
          key: a.id,
          node: (
            <Row
              href={`/alarms/monitors/${a.id}`}
              selected={selectedId === a.id}
              title={`Canary · ${a.name}`}
              sub={a.default_provider}
              subRight={`${usd(a.max_daily_canary_spend_usd, 2)} a day`}
            />
          ),
        });
      }
      const rets = retQ.data || [];
      if (rets.length)
        out.push({
          href: "",
          key: "g-ret",
          node: <Group label="Model retirements" count={rets.length} />,
        });
      for (const r of rets) {
        const slug = retirementSlug(r.model_id);
        const past = isPast(r.retirement_date);
        out.push({
          href: `/alarms/monitors/${slug}`,
          key: slug,
          node: (
            <Row
              href={`/alarms/monitors/${slug}`}
              selected={selectedId === slug}
              dot={past}
              title={`${r.model_id} ${past ? "retired" : "retires"} ${day(r.retirement_date)}`}
              sub={`${r.agents.length} ${r.agents.length === 1 ? "agent" : "agents"} · ${r.sessions} sessions`}
              subRight={`use ${r.recommended_replacement}`}
            />
          ),
        });
      }
      return out;
    }
    const out: Item[] = [];
    for (const g of GROUPS) {
      const rows = (alarms || []).filter((a) => a.status === g.status);
      if (!rows.length) continue;
      out.push({
        href: "",
        key: `g-${g.status}`,
        node: <Group label={g.label} count={rows.length} />,
      });
      for (const a of rows) {
        out.push({
          href: `/alarms/${a.id}`,
          key: a.id,
          node: (
            <Row
              href={`/alarms/${a.id}`}
              selected={selectedId === a.id}
              dot={a.status === "open"}
              title="Behaviour drift"
              right={shortTime(a.started_at)}
              sub={`${a.agent.name} · ${severityLabel(a.severity)}`}
              subRight={`confidence ${fixed(a.confidence_pct, 1)}%`}
            />
          ),
        });
      }
    }
    return out;
  }, [onMonitors, agents, alarms, retQ.data, selectedId]);

  const hrefs = items.filter((i) => i.href).map((i) => i.href);
  const current = hrefs.findIndex((h) => h.endsWith(`/${selectedId}`));
  const selectedAlarm = !onMonitors
    ? alarms?.find((a) => a.id === selectedId)
    : undefined;

  useListKeys({
    hrefs,
    current,
    extra: onMonitors
      ? {}
      : {
          e: () => {
            if (!selectedAlarm || status.pending) return;
            if (selectedAlarm.status !== "open") {
              toast.show(`This alarm is already ${selectedAlarm.status}.`);
              return;
            }
            void status.change(selectedAlarm, "acknowledged");
          },
        },
  });

  const monitorCount =
    agents && retQ.data ? agents.length + retQ.data.length : undefined;
  const error = agentsQ.error || (onMonitors ? retQ.error : alarmsQ.error);
  const loading = onMonitors ? !agents || !retQ.data : !alarms;

  return (
    <ListPane
      title="Alarms"
      sub="Behaviour changes that need a decision"
      tabs={
        <Tabs
          active={onMonitors ? "monitors" : "alarms"}
          items={[
            {
              key: "alarms",
              label: "Alarms",
              count: alarms?.length,
              href: "/alarms",
            },
            {
              key: "monitors",
              label: "Monitors",
              count: monitorCount,
              href: "/alarms/monitors",
            },
          ]}
        />
      }
      keys={
        onMonitors
          ? [
              { keys: "j k", label: "move" },
              { keys: "↵", label: "open" },
            ]
          : [
              { keys: "j k", label: "move" },
              { keys: "e", label: "acknowledge" },
              { keys: "↵", label: "open" },
            ]
      }
    >
      {error ? (
        <div style={{ padding: "8px 40px" }}>
          <ErrorNote
            error={error}
            onRetry={() =>
              agentsQ.error
                ? agentsQ.reload()
                : onMonitors
                  ? retQ.reload()
                  : alarmsQ.reload()
            }
          />
        </div>
      ) : loading ? (
        <SkeletonRows n={4} />
      ) : items.length === 0 ? (
        <p className="lempty">
          {onMonitors ? "No agents to monitor yet." : "No alarms yet."}
        </p>
      ) : (
        items.map((i) => <Fragment key={i.key}>{i.node}</Fragment>)
      )}
    </ListPane>
  );
}
