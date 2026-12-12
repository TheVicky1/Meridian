"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Plus, ShieldCheck } from "lucide-react";
import {
  Legend,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";

import {
  createAgentRule,
  getAgentFingerprint,
  listAgents,
  listAgentRules,
  SEEDED_AGENT,
  SEEDED_FINGERPRINT,
  SEEDED_RULES,
  updateRuleStatus,
  type AgentSummary,
  type BehaviourRule,
  type FingerprintSummaryResponse,
} from "@/lib/api";

const AXIS_LABELS: Array<{ key: keyof FingerprintSummaryResponse["radar_8_axis"]; label: string }> = [
  { key: "file_reads_per_edit", label: "File reads per edit" },
  { key: "thinking_length", label: "Thinking length" },
  { key: "tests_run_before_done", label: "Tests run before done" },
  { key: "checks_before_write_actions", label: "Checks before write actions" },
  { key: "steps_per_task", label: "Steps per task" },
  { key: "cost_per_task", label: "Cost per task" },
  { key: "refusal_rate", label: "Refusal rate" },
  { key: "latency", label: "Latency" },
];

export default function FingerprintPage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [fp, setFp] = useState<FingerprintSummaryResponse>(SEEDED_FINGERPRINT);
  const [rules, setRules] = useState<BehaviourRule[]>(SEEDED_RULES);
  const [fromFallback, setFromFallback] = useState(false);
  const [newRuleName, setNewRuleName] = useState("");
  const [firstTool, setFirstTool] = useState("check_order");
  const [secondTool, setSecondTool] = useState("refund");
  const [ruleError, setRuleError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) setSelectedAgentId(res.agents[0].id);
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      const [fpRes, rulesRes] = await Promise.all([
        getAgentFingerprint(selectedAgentId),
        listAgentRules(selectedAgentId),
      ]);
      setFp(fpRes.data);
      setFromFallback(fpRes.fromFallback);
      setRules(rulesRes);
    })();
  }, [selectedAgentId]);

  const radarData = useMemo(
    () =>
      AXIS_LABELS.map(({ key, label }) => ({
        axis: label,
        baseline: Number((fp.baseline_radar_8_axis[key] ?? 1.0).toFixed(2)),
        current: Number((fp.radar_8_axis[key] ?? 1.0).toFixed(2)),
      })),
    [fp]
  );

  const callouts = useMemo(() => {
    const items: string[] = [];
    for (const { key, label } of AXIS_LABELS) {
      const base = fp.baseline_radar_8_axis[key] ?? 1.0;
      const curr = fp.radar_8_axis[key] ?? 1.0;
      if (base > 0 && Math.abs(curr - base) >= 0.15) {
        const pct = Math.round(((curr - base) / base) * 100);
        items.push(`${label}: ${base.toFixed(2)} -> ${curr.toFixed(2)} (${pct > 0 ? `+${pct}` : pct}%)`);
      }
    }
    return items;
  }, [fp]);

  const handleRuleToggle = async (rule: BehaviourRule, nextStatus: "active" | "disabled") => {
    setRuleError(null);
    try {
      const updated = await updateRuleStatus(selectedAgentId, rule.id, nextStatus);
      setRules((prev) => prev.map((r) => (r.id === rule.id ? updated : r)));
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : "Failed to update rule status.");
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleName.trim()) return;
    setRuleError(null);
    try {
      const created = await createAgentRule(selectedAgentId, {
        name: newRuleName.trim(),
        rule_spec: { type: "precedes", first: firstTool.trim(), second: secondTool.trim() },
      });
      setRules((prev) => [created, ...prev]);
      setNewRuleName("");
    } catch (err) {
      setRuleError(err instanceof Error ? err.message : "Failed to create behaviour rule.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 1 · Behaviour Fingerprint
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            8-Axis Action Radar & Behaviour Rules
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
          <span className="rounded border px-2.5 py-1 font-mono text-xs" style={{ borderColor: "var(--border)" }}>
            {fp.sample_count} sessions · {fp.golden_set_count} golden
          </span>
          {fromFallback && (
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-[11px] text-amber-400">
              Seeded Preview
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* 8-Axis Radar Chart */}
        <section
          className="rounded-xl border p-5 lg:col-span-7"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="text-base font-semibold">Baseline vs. Current Behaviour Profile</h2>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
            Normalized to Baseline = 1.0 across all 8 action metrics (Slide 5 specification).
          </p>
          <div className="mt-4 h-[380px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={radarData} outerRadius="72%">
                <PolarGrid stroke="rgba(148,163,184,0.25)" />
                <PolarAngleAxis dataKey="axis" tick={{ fill: "currentColor", fontSize: 11 }} />
                <PolarRadiusAxis domain={[0, 1.2]} tickCount={4} tick={{ fontSize: 10 }} />
                <Radar
                  name="Baseline (1.0)"
                  dataKey="baseline"
                  stroke="#38bdf8"
                  fill="#38bdf8"
                  fillOpacity={0.15}
                />
                <Radar
                  name="Current"
                  dataKey="current"
                  stroke="#f59e0b"
                  fill="#f59e0b"
                  fillOpacity={0.35}
                />
                <Legend />
                <Tooltip />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Plain-English Diff Callouts & Violations */}
        <section
          className="space-y-4 rounded-xl border p-5 lg:col-span-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Plain-English Diff Summary</h2>
            <span className="rounded bg-rose-500/15 px-2 py-0.5 font-mono text-xs text-rose-400">
              {fp.rule_violations.total_violations} rule violations
            </span>
          </div>

          <div className="space-y-2">
            {callouts.length > 0 ? (
              callouts.map((line) => (
                <div
                  key={line}
                  className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 font-mono text-xs"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <span>{line}</span>
                </div>
              ))
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>All 8 behaviour axes within calibrated baseline noise floor.</span>
              </div>
            )}
          </div>

          {Object.keys(fp.rule_violations.by_rule).length > 0 && (
            <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
              <p className="font-mono text-xs font-semibold uppercase" style={{ color: "var(--muted)" }}>
                Violations by Rule
              </p>
              <ul className="mt-2 space-y-1 font-mono text-xs">
                {Object.entries(fp.rule_violations.by_rule).map(([ruleName, count]) => (
                  <li key={ruleName} className="flex justify-between">
                    <span>{ruleName}</span>
                    <span className="text-rose-400">{count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      {/* Behaviour Rules Panel */}
      <section
        className="space-y-4 rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <ShieldCheck className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
              Behaviour Rules (Manual & Auto-Mined)
            </h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Approve suggested auto-mined rules in 1 click or add custom precedes policies.
            </p>
          </div>
        </div>

        {ruleError && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 font-mono text-xs text-rose-400">
            {ruleError}
          </div>
        )}

        <form onSubmit={handleCreateRule} className="grid gap-2 sm:grid-cols-4">
          <input
            type="text"
            value={newRuleName}
            onChange={(e) => setNewRuleName(e.target.value)}
            placeholder="Rule name (e.g. Check order before refund)"
            className="rounded-md border bg-transparent px-3 py-1.5 text-sm outline-none sm:col-span-2"
            style={{ borderColor: "var(--border)" }}
          />
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={firstTool}
              onChange={(e) => setFirstTool(e.target.value)}
              placeholder="first tool"
              className="w-1/2 rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs outline-none"
              style={{ borderColor: "var(--border)" }}
            />
            <span className="font-mono text-xs">→</span>
            <input
              type="text"
              value={secondTool}
              onChange={(e) => setSecondTool(e.target.value)}
              placeholder="second tool"
              className="w-1/2 rounded-md border bg-transparent px-2 py-1.5 font-mono text-xs outline-none"
              style={{ borderColor: "var(--border)" }}
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-black"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Plus className="h-3.5 w-3.5" /> Add Rule
          </button>
        </form>

        <div className="divide-y rounded-lg border" style={{ borderColor: "var(--border)" }}>
          {rules.map((rule) => (
            <div key={rule.id} className="flex flex-col justify-between gap-3 p-3.5 sm:flex-row sm:items-center">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold">{rule.name}</span>
                  <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase">
                    {rule.source}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                      rule.status === "active"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : rule.status === "suggested"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-neutral-500/20 text-neutral-400"
                    }`}
                  >
                    {rule.status}
                  </span>
                </div>
                <p className="mt-1 font-mono text-xs" style={{ color: "var(--muted)" }}>
                  {JSON.stringify(rule.rule_spec)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {rule.status !== "active" && (
                  <button
                    type="button"
                    onClick={() => handleRuleToggle(rule, "active")}
                    className="rounded-md bg-emerald-500/20 px-3 py-1 font-mono text-xs text-emerald-300 hover:bg-emerald-500/30"
                  >
                    Approve
                  </button>
                )}
                {rule.status !== "disabled" && (
                  <button
                    type="button"
                    onClick={() => handleRuleToggle(rule, "disabled")}
                    className="rounded-md border px-3 py-1 font-mono text-xs hover:bg-white/5"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Disable
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
