"use client";

import { useState } from "react";
import { Button, Detail, DetailHeader, Empty, ErrorNote, Field, SectionHead, Select, SkeletonRows, useToast, WriteButton } from "@/components/ui";
import { CHANNEL_TYPES, createChannel, listChannels, type AlertChannel, type Agent, type ChannelType } from "@/lib/api";
import { useAgents } from "@/lib/data";
import { invalidate, useQuery } from "@/lib/query";
import { isInputError } from "../shared";

const TYPE_LABEL: Record<ChannelType, string> = {
  slack: "Slack",
  pagerduty: "PagerDuty",
  linear: "Linear",
  jira: "Jira",
  email: "Email",
  webhook: "Webhook",
};

const PLACEHOLDER: Record<ChannelType, string> = {
  slack: "https://hooks.slack.com/services/…",
  pagerduty: "https://events.pagerduty.com/v2/enqueue",
  linear: "https://api.linear.app/…",
  jira: "https://your-team.atlassian.net/…",
  email: "https://your-mail-relay.example.com/…",
  webhook: "https://example.com/meridian-alarms",
};

type ChannelRow = AlertChannel & { agent: Agent };

export default function NotificationSettings() {
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const ids = (agents || []).map((a) => a.id).join(",");
  const chQ = useQuery(agents ? `channels:all:${ids}` : null, async () => {
    const lists = await Promise.all(agents!.map((a) => listChannels(a.id)));
    return agents!.flatMap((a, i) => lists[i].map((c) => ({ ...c, agent: a })));
  });

  const error = agentsQ.error || chQ.error;
  return (
    <Detail>
      <DetailHeader crumb="Settings" title="Notifications" meta={<span>Where an agent&apos;s drift alarms are sent.</span>} />
      {error ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={error} onRetry={() => (agentsQ.error ? agentsQ.reload() : chQ.reload())} />
        </div>
      ) : !chQ.data ? (
        <SkeletonRows n={3} />
      ) : chQ.data.length === 0 ? (
        <p className="fog" style={{ marginTop: 32 }}>
          No channels yet. Alarms only show up in the Explorer until you add one below.
        </p>
      ) : (
        <ChannelTable rows={chQ.data} />
      )}
      {agents && agents.length === 0 ? (
        <div style={{ marginTop: 32, maxWidth: "var(--block)" }}>
          <Empty text="Channels belong to an agent. Add an agent first." action={<Button href="/agents/new">Add agent</Button>} />
        </div>
      ) : (
        agents && <AddChannel agents={agents} />
      )}
    </Detail>
  );
}

function ChannelTable({ rows }: { rows: ChannelRow[] }) {
  return (
    <table className="tbl" style={{ marginTop: 32 }}>
      <thead>
        <tr>
          <th style={{ width: 120 }}>Channel</th>
          <th>Target</th>
          <th>Agent</th>
          <th style={{ width: 90 }}>Signed</th>
          <th style={{ width: 90 }}>Enabled</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((c) => (
          <tr key={c.id}>
            <td>{TYPE_LABEL[c.channel_type] || c.channel_type}</td>
            <td style={{ maxWidth: 300 }}>
              <span className="mono fog ell" style={{ display: "block" }}>
                {maskTarget(c.target_url)}
              </span>
            </td>
            <td className="fog">{c.agent.name}</td>
            <td className="fog">{c.has_signing_secret ? "Yes" : "No"}</td>
            <td className={c.enabled ? "" : "fog"}>{c.enabled ? "Yes" : "Off"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AddChannel({ agents }: { agents: Agent[] }) {
  const toast = useToast();
  const [agentId, setAgentId] = useState(agents[0]?.id || "");
  const [type, setType] = useState<ChannelType>("slack");
  const [url, setUrl] = useState("");
  const [extra, setExtra] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const extraLabel = type === "pagerduty" ? "Routing key" : type === "webhook" ? "Signing secret (optional)" : null;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setError(null);
    try {
      await createChannel(agentId, {
        channel_type: type,
        target_url: url.trim(),
        ...(type === "pagerduty" && extra.trim() ? { routing_key: extra.trim() } : {}),
        ...(type === "webhook" && extra.trim() ? { signing_secret: extra.trim() } : {}),
      });
      toast.show(`${TYPE_LABEL[type]} channel added`);
      setUrl("");
      setExtra("");
      invalidate("channels:");
    } catch (err) {
      if (isInputError(err)) setError((err as Error).message);
      else toast.show((err as Error).message, { bad: true });
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={add} style={{ maxWidth: "var(--block)" }}>
      <SectionHead title="Add channel" right="Only public https URLs are accepted" />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginTop: 16 }}>
        <Field label="Agent">
          <Select label="Agent" value={agentId} onChange={setAgentId} options={agents.map((a) => ({ value: a.id, label: a.name }))} />
        </Field>
        <Field label="Type">
          <Select
            label="Type"
            value={type}
            onChange={(v) => {
              setType(v as ChannelType);
              setExtra("");
            }}
            options={CHANNEL_TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }))}
          />
        </Field>
        <div style={{ gridColumn: extraLabel ? "auto" : "1 / -1" }}>
          <Field label="Target URL">
            <input className="inp mono" required inputMode="url" aria-label="Target URL" placeholder={PLACEHOLDER[type]} value={url} onChange={(e) => setUrl(e.target.value)} />
          </Field>
        </div>
        {extraLabel && (
          <Field label={extraLabel}>
            <input className="inp mono" type="password" autoComplete="off" aria-label={extraLabel} value={extra} onChange={(e) => setExtra(e.target.value)} />
          </Field>
        )}
      </div>
      {error && <p className="err">{error}</p>}
      <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
        <WriteButton variant="primary" type="submit" icon="plus" disabled={pending || url.trim().length < 8}>
          {pending ? "Adding…" : "Add channel"}
        </WriteButton>
      </div>
    </form>
  );
}

/** Webhook URLs (Slack, PagerDuty…) work as secrets: show the host and the last 4 characters only. */
function maskTarget(url: string): string {
  if (url.startsWith("mailto:") || !url.includes("://")) return url;
  try {
    const u = new URL(url);
    const rest = `${u.pathname}${u.search}`;
    return rest.length > 1 ? `${u.host}/…${rest.slice(-4)}` : u.host;
  } catch {
    return `…${url.slice(-4)}`;
  }
}
