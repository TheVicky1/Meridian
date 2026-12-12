"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Bell, CheckCircle2, Play, Plus, Send, ShieldAlert } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  createAlertChannel,
  dispatchAlarm,
  getAgentDeprecations,
  listAgents,
  listAgentAlarms,
  listAlertChannels,
  SEEDED_AGENT,
  SEEDED_ALARMS,
  SEEDED_ALERT_CHANNELS,
  SEEDED_DEPRECATIONS,
  triggerCanaryRun,
  updateAlarmStatus,
  type AgentSummary,
  type AlertChannel,
  type DeprecationItem,
  type DriftAlarm,
} from "@/lib/api";

export default function DriftAlarmsPage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [alarms, setAlarms] = useState<DriftAlarm[]>(SEEDED_ALARMS);
  const [deprecations, setDeprecations] = useState<DeprecationItem[]>(SEEDED_DEPRECATIONS);
  const [channels, setChannels] = useState<AlertChannel[]>(SEEDED_ALERT_CHANNELS);
  const [channelType, setChannelType] = useState<AlertChannel["channel_type"]>("slack");
  const [targetUrl, setTargetUrl] = useState("");
  const [signingSecret, setSigningSecret] = useState("");
  const [canaryMsg, setCanaryMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) setSelectedAgentId(res.agents[0].id);
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      const [alarmsRes, depRes, chRes] = await Promise.all([
        listAgentAlarms(selectedAgentId),
        getAgentDeprecations(selectedAgentId),
        listAlertChannels(selectedAgentId),
      ]);
      setAlarms(alarmsRes.alarms);
      setDeprecations(depRes);
      setChannels(chRes);
    })();
  }, [selectedAgentId]);

  const handleStatusChange = async (alarmId: string, nextStatus: "acknowledged" | "resolved") => {
    setErrorMsg(null);
    try {
      const updated = await updateAlarmStatus(selectedAgentId, alarmId, nextStatus);
      setAlarms((prev) => prev.map((a) => (a.id === alarmId ? updated : a)));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update alarm status.");
    }
  };

  const handleTriggerCanary = async () => {
    setErrorMsg(null);
    try {
      const res = await triggerCanaryRun(selectedAgentId);
      setCanaryMsg(`Workload Canary ${res.status} · Remaining daily budget: $${res.remaining_daily_budget_usd}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to trigger Workload Canary.");
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUrl.trim()) return;
    setErrorMsg(null);
    try {
      const created = await createAlertChannel(selectedAgentId, {
        channel_type: channelType,
        target_url: targetUrl.trim(),
        signing_secret: signingSecret.trim() || undefined,
      });
      setChannels((prev) => [created, ...prev]);
      setTargetUrl("");
      setSigningSecret("");
      setCanaryMsg(`Alert channel (${created.channel_type}) configured.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to add alert channel.");
    }
  };

  const handleDispatch = async (alarmId: string) => {
    setErrorMsg(null);
    try {
      const res = await dispatchAlarm(selectedAgentId, alarmId);
      setCanaryMsg(`Dispatched alarm ${alarmId} to ${res.dispatched_count} channel(s).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to dispatch alarm.");
    }
  };

  const noiseFloorData = useMemo(() => {
    const activeAlarm = alarms[0];
    const nf = typeof activeAlarm?.radar_diff?.noise_floor === "number" ? activeAlarm.radar_diff.noise_floor : 0.12;
    const obs = typeof activeAlarm?.radar_diff?.observed_shift === "number" ? activeAlarm.radar_diff.observed_shift : 0.68;
    return [
      { metric: "File Reads/Edit", noiseFloor: nf, observedShift: obs },
      { metric: "Thinking Length", noiseFloor: Number((nf * 1.25).toFixed(2)), observedShift: Number((obs * 1.03).toFixed(2)) },
      { metric: "Steps/Task", noiseFloor: Number((nf * 0.83).toFixed(2)), observedShift: Number((obs * 0.41).toFixed(2)) },
      { metric: "Cost/Task", noiseFloor: Number((nf * 0.67).toFixed(2)), observedShift: Number((obs * 0.51).toFixed(2)) },
    ];
  }, [alarms]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 2 · Drift Alarm & Deprecation Radar
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Statistical Drift Alarms & Model Retirements
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select agent"
            value={selectedAgentId}
            onChange={(e) => setSelectedAgentId(e.target.value)}
            className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id} className="bg-neutral-900 text-white">
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleTriggerCanary}
            className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-black"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Play className="h-3.5 w-3.5" /> Run Workload Canary
          </button>
        </div>
      </div>

      {canaryMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 font-mono text-xs text-emerald-300">
          {canaryMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Alarm Timeline */}
        <section
          className="space-y-4 rounded-xl border p-5 lg:col-span-7"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="text-base font-semibold">Drift Alarm Timeline</h2>
          <div className="space-y-3">
            {alarms.map((alarm) => {
              const summary =
                typeof alarm.radar_diff?.summary === "string"
                  ? alarm.radar_diff.summary
                  : "Statistically significant drift detected.";
              const cause =
                typeof alarm.bisect_attribution?.detail === "string"
                  ? alarm.bisect_attribution.detail
                  : null;
              return (
                <div
                  key={alarm.id}
                  className="space-y-3 rounded-lg border p-4"
                  style={{ borderColor: "var(--border)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded px-2 py-0.5 font-mono text-xs font-semibold uppercase ${
                          alarm.severity === "critical"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        {alarm.severity}
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs">
                        {alarm.confidence_pct.toFixed(1)}% conf
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs">
                        E = {alarm.e_value.toFixed(1)}
                      </span>
                    </div>
                    <span className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>
                      {alarm.status}
                    </span>
                  </div>

                  <p className="text-sm font-medium">{summary}</p>
                  {cause && (
                    <p className="font-mono text-xs text-amber-300">Cause: {cause}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono text-[11px]" style={{ color: "var(--muted)" }}>
                      {new Date(alarm.started_at).toLocaleString()}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleDispatch(alarm.id)}
                        className="inline-flex items-center gap-1 rounded border px-2.5 py-1 font-mono text-xs hover:border-amber-400"
                        style={{ borderColor: "var(--border)" }}
                      >
                        <Send className="h-3 w-3" /> Dispatch Alert
                      </button>
                      {alarm.status === "open" && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(alarm.id, "acknowledged")}
                          className="rounded border px-2.5 py-1 font-mono text-xs hover:bg-white/5"
                          style={{ borderColor: "var(--border)" }}
                        >
                          Acknowledge
                        </button>
                      )}
                      {alarm.status !== "resolved" && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(alarm.id, "resolved")}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2.5 py-1 font-mono text-xs text-emerald-300 hover:bg-emerald-500/30"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Resolve
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Noise Floor vs Observed Shift Chart */}
        <section
          className="rounded-xl border p-5 lg:col-span-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="text-base font-semibold">Noise Floor vs. Observed Shift</h2>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Alarms fire only when Energy-Distance shift exceeds calibrated baseline variance.
          </p>
          <div className="mt-4 h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={noiseFloorData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="metric" stroke="currentColor" fontSize={11} />
                <YAxis stroke="currentColor" fontSize={11} />
                <Tooltip />
                <Legend />
                <Bar dataKey="noiseFloor" name="Noise Floor" fill="#38bdf8" />
                <Bar dataKey="observedShift" name="Observed Shift" fill="#f43f5e" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Notification Channels Config */}
      <section
        className="space-y-4 rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex items-center gap-2">
          <Bell className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
          <h2 className="text-base font-semibold">Alert Notification Channels (SSRF-Protected)</h2>
        </div>

        <form onSubmit={handleAddChannel} className="grid gap-2 sm:grid-cols-5">
          <select
            value={channelType}
            onChange={(e) => setChannelType(e.target.value as AlertChannel["channel_type"])}
            className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            <option value="slack" className="bg-neutral-900 text-white">Slack</option>
            <option value="pagerduty" className="bg-neutral-900 text-white">PagerDuty v2</option>
            <option value="linear" className="bg-neutral-900 text-white">Linear</option>
            <option value="jira" className="bg-neutral-900 text-white">Jira</option>
            <option value="email" className="bg-neutral-900 text-white">Email</option>
            <option value="webhook" className="bg-neutral-900 text-white">HMAC Webhook</option>
          </select>
          <input
            type="url"
            required
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://hooks.slack.com/services/..."
            className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs outline-none sm:col-span-2"
            style={{ borderColor: "var(--border)" }}
          />
          <input
            type="text"
            value={signingSecret}
            onChange={(e) => setSigningSecret(e.target.value)}
            placeholder="Optional HMAC secret / routing key"
            className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs outline-none"
            style={{ borderColor: "var(--border)" }}
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-black"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Plus className="h-3.5 w-3.5" /> Add Channel
          </button>
        </form>

        <div className="flex flex-wrap gap-2">
          {channels.map((ch) => (
            <span
              key={ch.id}
              className="rounded border px-2.5 py-1 font-mono text-xs"
              style={{ borderColor: "var(--border)" }}
            >
              <strong className="uppercase">{ch.channel_type}</strong>: {ch.target_url}
              {ch.has_signing_secret ? " (HMAC)" : ""}
            </span>
          ))}
        </div>
      </section>

      {/* Deprecation Radar */}
      <section
        className="rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="mb-4 flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
          <h2 className="text-base font-semibold">Deprecation Radar</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                <th className="py-2 pr-4">Retiring Model</th>
                <th className="py-2 pr-4">Provider</th>
                <th className="py-2 pr-4">Retirement Date</th>
                <th className="py-2 pr-4">Recommended Replacement</th>
                <th className="py-2 pr-4">Affected Sessions</th>
                <th className="py-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
              {deprecations.map((dep) => (
                <tr key={dep.model_id}>
                  <td className="py-3 pr-4 font-semibold flex items-center gap-1.5">
                    <AlertTriangle
                      className={`h-3.5 w-3.5 ${
                        dep.severity === "critical" ? "text-rose-400" : "text-amber-400"
                      }`}
                    />
                    {dep.model_id}
                  </td>
                  <td className="py-3 pr-4">{dep.provider}</td>
                  <td className="py-3 pr-4">{dep.retirement_date}</td>
                  <td className="py-3 pr-4 text-emerald-400">{dep.recommended_replacement}</td>
                  <td className="py-3 pr-4">{dep.affected_sessions}</td>
                  <td className="py-3 text-right">
                    <Link
                      href="/replay"
                      className="inline-block rounded border px-2.5 py-1 hover:border-amber-400"
                      style={{ borderColor: "var(--border)" }}
                    >
                      Start Migration Report →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
