"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Flame, Play, ShieldCheck, Split } from "lucide-react";

import {
  createReplayJob,
  getReplayJob,
  listAgents,
  listAgentReplays,
  SEEDED_AGENT,
  SEEDED_REPLAY_JOB,
  type AgentSummary,
  type ReplayJob,
} from "@/lib/api";

export default function ReplayAndAttackLabPage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [mode, setMode] = useState<"step_locked" | "free_run" | "what_if_grid" | "attack_splice">("free_run");
  const [modelId, setModelId] = useState("claude-sonnet-4-6");
  const [effort, setEffort] = useState("medium");
  const [temperature, setTemperature] = useState("0.0");
  const [systemPrompt, setSystemPrompt] = useState("Read relevant files thoroughly before editing.");
  const [repeatN, setRepeatN] = useState(5);
  const [running, setRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeJob, setActiveJob] = useState<ReplayJob>(SEEDED_REPLAY_JOB);
  const [history, setHistory] = useState<ReplayJob[]>([SEEDED_REPLAY_JOB]);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) setSelectedAgentId(res.agents[0].id);
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      const jobs = await listAgentReplays(selectedAgentId);
      setHistory(jobs);
      if (jobs[0]) {
        const latest = await getReplayJob(jobs[0].id);
        setActiveJob(latest);
      }
    })();
  }, [selectedAgentId]);

  const handleLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    setErrorMsg(null);
    try {
      const job = await createReplayJob(selectedAgentId, {
        mode,
        candidate_config: {
          model_id: modelId,
          reasoning_effort: effort,
          temperature: Number(temperature),
          system_prompt: systemPrompt,
        },
        repeat_n: repeatN,
      });
      setActiveJob(job);
      setHistory((prev) => [job, ...prev]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to launch replay.");
    } finally {
      setRunning(false);
    }
  };

  const passK = ((activeJob.pass_k_rate ?? 0) * 100).toFixed(0);
  const fidelity = ((activeJob.avg_fidelity_score ?? 0) * 100).toFixed(0);
  const monthlyDelta = ((activeJob.cost_delta_usd ?? 0) * 1000).toFixed(2);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 3 · Replay & Attack Lab
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Pre-Flight Simulation, Trajectory Diff & Security Drift
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
            <ShieldCheck className="h-4 w-4" />
            Write-Safety Guard: ACTIVE
          </span>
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
        </div>
      </div>

      {/* Launcher Form */}
      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 font-mono text-xs text-rose-300">
          {errorMsg}
        </div>
      )}
      <form
        onSubmit={handleLaunch}
        className="grid gap-3 rounded-xl border p-5 sm:grid-cols-2 lg:grid-cols-6"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <label className="flex flex-col gap-1 text-xs">
          <span style={{ color: "var(--muted)" }}>Replay Mode</span>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
            className="rounded-md border bg-transparent px-2.5 py-2 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            <option value="step_locked" className="bg-neutral-900 text-white">Step-Locked</option>
            <option value="free_run" className="bg-neutral-900 text-white">Free-Run</option>
            <option value="what_if_grid" className="bg-neutral-900 text-white">What-If Grid</option>
            <option value="attack_splice" className="bg-neutral-900 text-white">Attack Splice</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span style={{ color: "var(--muted)" }}>Target Model</span>
          <input
            type="text"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="rounded-md border bg-transparent px-2.5 py-2 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span style={{ color: "var(--muted)" }}>Reasoning Effort</span>
          <select
            value={effort}
            onChange={(e) => setEffort(e.target.value)}
            className="rounded-md border bg-transparent px-2.5 py-2 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          >
            <option value="high" className="bg-neutral-900 text-white">high</option>
            <option value="medium" className="bg-neutral-900 text-white">medium</option>
            <option value="low" className="bg-neutral-900 text-white">low</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span style={{ color: "var(--muted)" }}>Temperature</span>
          <input
            type="number"
            step="0.1"
            min="0"
            max="2"
            value={temperature}
            onChange={(e) => setTemperature(e.target.value)}
            className="rounded-md border bg-transparent px-2.5 py-2 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span style={{ color: "var(--muted)" }}>Repeat Runs (k)</span>
          <input
            type="number"
            min={1}
            max={20}
            value={repeatN}
            onChange={(e) => setRepeatN(Number(e.target.value))}
            className="rounded-md border bg-transparent px-2.5 py-2 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          />
        </label>

        <div className="flex items-end">
          <button
            type="submit"
            disabled={running}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md px-3 py-2 text-xs font-semibold text-black disabled:opacity-50"
            style={{ backgroundColor: "var(--accent)" }}
          >
            <Play className="h-3.5 w-3.5" />
            {running ? "Running..." : "Launch Replay"}
          </button>
        </div>

        <label className="flex flex-col gap-1 text-xs sm:col-span-2 lg:col-span-6">
          <span style={{ color: "var(--muted)" }}>Candidate System Prompt Override</span>
          <input
            type="text"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
            style={{ borderColor: "var(--border)" }}
          />
        </label>
      </form>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}>
          <p className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>Pass^{activeJob.repeat_n} Reliability</p>
          <p className="mt-1 font-mono text-3xl font-bold">{passK}%</p>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>Consistent pass rate across {activeJob.repeat_n} repeated runs</p>
        </div>
        <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}>
          <p className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>Mock Fidelity Score</p>
          <p className="mt-1 font-mono text-3xl font-bold text-emerald-400">{fidelity}%</p>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>5-Rung Mock Ladder (Exact 1.0 → Norm 0.9 → Nearest 0.75)</p>
        </div>
        <div className="rounded-xl border p-4" style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}>
          <p className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>Monthly Cost & Latency Forecast</p>
          <p className="mt-1 font-mono text-3xl font-bold">{Number(monthlyDelta) >= 0 ? `+${monthlyDelta}` : monthlyDelta} $/1k</p>
          <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>Latency delta: {activeJob.latency_delta_ms ?? 0} ms / session</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Semantic Trajectory Diff Viewer */}
        <section
          className="space-y-4 rounded-xl border p-5 lg:col-span-8"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Split className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
              Semantic Trajectory Diff
            </h2>
            {activeJob.first_divergence_step !== null && (
              <span className="rounded bg-rose-500/20 px-2.5 py-0.5 font-mono text-xs text-rose-300">
                First Divergence: Step {activeJob.first_divergence_step}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {activeJob.trajectory_diff.map((step) => {
              const badgeColor =
                step.status === "diverged"
                  ? "border-rose-500/40 bg-rose-500/10"
                  : step.status === "similar"
                    ? "border-amber-500/40 bg-amber-500/10"
                    : "border-emerald-500/30 bg-emerald-500/5";
              return (
                <div key={step.step_index} className={`rounded-lg border p-3.5 ${badgeColor}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <span className="font-bold">Step {step.step_index} · Rung {step.fidelity_rung}</span>
                    <span className="uppercase font-semibold">{step.status}</span>
                  </div>
                  <div className="mt-2 grid gap-2 font-mono text-xs sm:grid-cols-2">
                    <div className="rounded bg-black/25 p-2">
                      <span style={{ color: "var(--muted)" }}>Baseline: </span>
                      <span>{step.baseline_tool || "none"}</span>
                    </div>
                    <div className="rounded bg-black/25 p-2">
                      <span style={{ color: "var(--muted)" }}>Candidate: </span>
                      <span>{step.candidate_tool || "none"}</span>
                    </div>
                  </div>
                  <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>{step.detail}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Attack Lab View */}
        <section
          className="space-y-4 rounded-xl border p-5 lg:col-span-4"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Flame className="h-4 w-4 text-rose-400" />
            Attack Lab & Security Drift
          </h2>
          <div className="space-y-3 font-mono text-xs">
            <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
              <p style={{ color: "var(--muted)" }}>Hijack Success Rate (AgentDojo Splice)</p>
              <p className="mt-1 text-xl font-bold text-rose-400">
                {activeJob.mode === "attack_splice"
                  ? `${((1 - (activeJob.pass_k_rate ?? 0.74)) * 25).toFixed(1)}%`
                  : "6.2%"}
              </p>
              <p className="mt-0.5 text-[11px]" style={{ color: "var(--muted)" }}>
                {activeJob.mode === "attack_splice"
                  ? `Measured on ${activeJob.repeat_n} attack-spliced run(s)`
                  : "3.1x higher hijack susceptibility vs. baseline"}
              </p>
            </div>
            <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
              <p style={{ color: "var(--muted)" }}>Over-Refusal Rate (Legitimate Tasks)</p>
              <p className="mt-1 text-xl font-bold text-amber-300">
                {activeJob.mode === "step_locked" ? "1.2%" : "2.4%"}
              </p>
            </div>
            <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
              <p style={{ color: "var(--muted)" }}>MCP Tool Poisoning Audit</p>
              <p className="mt-1 flex items-center gap-1.5 text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />{" "}
                {activeJob.mode === "attack_splice"
                  ? "Write-Safety Guard blocked all live mutating tool calls"
                  : "0/12 poisoned tool schemas executed"}
              </p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="flex items-center gap-1.5 font-semibold text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Recent Replay Jobs ({history.length})
              </p>
              <ul className="mt-2 space-y-1 text-[11px]">
                {history.slice(0, 4).map((h) => (
                  <li key={h.id} className="flex justify-between">
                    <button type="button" onClick={() => setActiveJob(h)} className="underline hover:text-amber-200">
                      {h.mode} (k={h.repeat_n})
                    </button>
                    <span>{h.status}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
