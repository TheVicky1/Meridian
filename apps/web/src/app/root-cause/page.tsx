"use client";

import React, { useEffect, useState } from "react";
import { Calendar, Download, FileSearch, GitBranch } from "lucide-react";

import {
  downloadEvidencePack,
  listAgents,
  listAgentAlarms,
  SEEDED_AGENT,
  SEEDED_ALARMS,
  SEEDED_BISECT,
  triggerStackBisect,
  type AgentSummary,
  type BisectResponse,
  type DriftAlarm,
} from "@/lib/api";

const BAR_COLORS: Record<string, string> = {
  effort: "#f43f5e",
  model: "#f59e0b",
  prompt: "#38bdf8",
  tools: "#10b981",
};

export default function RootCausePage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [alarms, setAlarms] = useState<DriftAlarm[]>(SEEDED_ALARMS);
  const [bisect, setBisect] = useState<BisectResponse>(SEEDED_BISECT);
  const [running, setRunning] = useState(false);
  const [exportMsg, setExportMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) setSelectedAgentId(res.agents[0].id);
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await listAgentAlarms(selectedAgentId);
      setAlarms(res.alarms);
    })();
  }, [selectedAgentId]);

  const activeAgent = agents.find((a) => a.id === selectedAgentId) ?? SEEDED_AGENT;
  const activeAlarm = alarms[0] ?? SEEDED_ALARMS[0];

  const handleRunBisect = async () => {
    setRunning(true);
    setExportMsg(null);
    try {
      const res = await triggerStackBisect(selectedAgentId, {
        alarm_id: activeAlarm.id,
        baseline_snapshot: { reasoning_effort: "high", model_id: "claude-sonnet-4-6" },
        candidate_snapshot: { reasoning_effort: "medium", model_id: "claude-sonnet-4-6" },
      });
      setBisect(res);
    } catch (err) {
      setExportMsg(err instanceof Error ? err.message : "Failed to run Stack Bisect.");
    } finally {
      setRunning(false);
    }
  };

  const handleExportEvidence = async () => {
    await downloadEvidencePack(activeAlarm, activeAgent.name);
    setExportMsg(`Downloaded meridian-evidence-pack-${activeAlarm.id}.json`);
  };

  const totalScore = bisect.dimensions.reduce((acc, d) => acc + d.blame_score, 0) || 1;
  const topDim = bisect.dimensions.reduce(
    (best, d) => (d.blame_score > best.blame_score ? d : best),
    bisect.dimensions[0]
  );
  const topPct = topDim ? Math.round((topDim.blame_score / totalScore) * 100) : 91;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 4 · Root Cause & Evidence Pack
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Stack Bisect Attribution & Signed Evidence Report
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
            disabled={running}
            onClick={handleRunBisect}
            className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs hover:border-amber-400"
            style={{ borderColor: "var(--border)" }}
          >
            <GitBranch className="h-3.5 w-3.5" />
            {running ? "Bisecting..." : "Run Stack Bisect"}
          </button>
          <button
            type="button"
            onClick={handleExportEvidence}
            className="inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold text-black"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Download className="h-3.5 w-3.5" /> Export Evidence Pack
          </button>
        </div>
      </div>

      {exportMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 font-mono text-xs text-emerald-300">
          {exportMsg}
        </div>
      )}

      {/* Stack Bisect Attribution Bar */}
      <section
        className="space-y-4 rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <FileSearch className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
            Stack Bisect Attribution
          </h2>
          <span className="rounded bg-rose-500/20 px-2.5 py-0.5 font-mono text-xs text-rose-300">
            Primary Cause: {bisect.primary_cause.toUpperCase()}
          </span>
        </div>

        <div className="flex h-6 w-full overflow-hidden rounded-lg border" style={{ borderColor: "var(--border)" }}>
          {bisect.dimensions.map((d) => {
            const pct = Math.max(4, Math.round((d.blame_score / totalScore) * 100));
            return (
              <div
                key={d.dimension}
                style={{ width: `${pct}%`, backgroundColor: BAR_COLORS[d.dimension] || "#64748b" }}
                title={`${d.dimension}: ${pct}%`}
                className="flex items-center justify-center font-mono text-[10px] font-bold text-black"
              >
                {pct >= 12 ? `${d.dimension} ${pct}%` : ""}
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {bisect.dimensions.map((d) => {
            const pct = Math.round((d.blame_score / totalScore) * 100);
            return (
              <div key={d.dimension} className="rounded-lg border p-3 font-mono text-xs" style={{ borderColor: "var(--border)" }}>
                <div className="flex items-center justify-between">
                  <span className="font-semibold uppercase">{d.dimension}</span>
                  <span>{pct}%</span>
                </div>
                <p className="mt-1 text-[11px]" style={{ color: "var(--muted)" }}>{d.detail}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* First-Bad-Date & Plain-English Report */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section
          className="space-y-3 rounded-xl border p-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Calendar className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
            First-Bad-Date Marker
          </h2>
          <p className="font-mono text-2xl font-bold">
            {new Date(activeAlarm.started_at).toUTCString()}
          </p>
          <p className="text-sm" style={{ color: "var(--muted)" }}>
            Sequential E-value process crossed threshold (E = {activeAlarm.e_value.toFixed(1)}, p ={" "}
            {activeAlarm.p_value}) at this timestamp.
          </p>
        </section>

        <section
          className="space-y-3 rounded-xl border p-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="text-base font-semibold">Plain-English Provider Evidence Report</h2>
          <p className="rounded-lg border p-3.5 text-sm leading-relaxed" style={{ borderColor: "var(--border)" }}>
            Since {new Date(activeAlarm.started_at).toLocaleDateString()}, your agent{" "}
            <span className="font-mono font-semibold">{activeAgent.name}</span> experienced a{" "}
            <span className="font-semibold text-rose-400">{activeAlarm.confidence_pct.toFixed(1)}% confidence</span>{" "}
            behavioural shift:{" "}
            {typeof activeAlarm.radar_diff?.summary === "string"
              ? activeAlarm.radar_diff.summary
              : "files read before editing dropped 6.6 -> 2.0 and thinking length fell 70%"}
            . Stack Bisect attributes <span className="font-mono font-semibold">{topPct}%</span> of the variance to{" "}
            <span className="font-mono">{bisect.primary_cause}</span> ({topDim?.detail || "high -> medium"}), not
            unrelated code.
          </p>
        </section>
      </div>
    </div>
  );
}
