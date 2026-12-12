"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Award, Clock, Cpu, DollarSign, Layers, Search, Terminal } from "lucide-react";

import {
  getSessionDetail,
  listAgents,
  listSessions,
  SEEDED_AGENT,
  SEEDED_SESSIONS,
  type AgentSummary,
  type SessionDetailResponse,
  type SessionSummary,
} from "@/lib/api";

function sumSessionStats(detail: SessionDetailResponse | null) {
  if (!detail) return { thinking: 0, cost: 0, latency: 0, steps: 0 };
  const steps = detail.cassette?.steps || [];
  let thinking = 0;
  let cost = 0;
  let latency = 0;
  for (const s of steps) {
    thinking += s.thinking_tokens || 0;
    cost += s.cost_usd || 0;
    latency += s.latency_ms || 0;
  }
  return { thinking, cost, latency, steps: steps.length };
}

export default function FlightRecorderPage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [detail, setDetail] = useState<SessionDetailResponse | null>(SEEDED_SESSIONS[0]);
  const [goldenOnly, setGoldenOnly] = useState(false);
  const [query, setQuery] = useState("");
  const [fromFallback, setFromFallback] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) {
        setSelectedAgentId(res.agents[0].id);
      }
    })();
  }, []);

  useEffect(() => {
    void (async () => {
      const res = await listSessions(selectedAgentId, 1, 50, goldenOnly ? true : undefined);
      setSessions(res.data.items);
      setFromFallback(res.fromFallback);
      if (res.data.items[0]) {
        setSelectedId(res.data.items[0].id);
      }
    })();
  }, [selectedAgentId, goldenOnly]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    void (async () => {
      try {
        const d = await getSessionDetail(selectedId);
        if (active) setDetail(d);
      } catch {
        if (active) setDetail(null);
      } finally {
        if (active) setLoadingDetail(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sessions;
    return sessions.filter(
      (s) =>
        (s.external_session_id || s.id).toLowerCase().includes(q) ||
        s.stack_snapshot.model_id.toLowerCase().includes(q) ||
        s.stack_snapshot.provider.toLowerCase().includes(q) ||
        (s.stack_snapshot.reasoning_effort || "").toLowerCase().includes(q)
    );
  }, [sessions, query]);

  // Keyboard shortcuts: j / k to navigate recorded sessions
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (filtered.length === 0) return;
      const idx = filtered.findIndex((s) => s.id === selectedId);
      if (e.key === "j") {
        e.preventDefault();
        const next = filtered[Math.min(filtered.length - 1, Math.max(0, idx + 1))];
        if (next) setSelectedId(next.id);
      } else if (e.key === "k") {
        e.preventDefault();
        const prev = filtered[Math.max(0, idx - 1)];
        if (prev) setSelectedId(prev.id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, selectedId]);

  const stats = sumSessionStats(detail);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 0 · Flight Recorder
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            OpenCassette v1.0 Session Timeline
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
                {a.name} ({a.default_provider})
              </option>
            ))}
          </select>
          {fromFallback && (
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-[11px] text-amber-400">
              Seeded Preview
            </span>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4" style={{ color: "var(--muted)" }} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by session ID, model, provider, reasoning_effort..."
            className="w-full rounded-md border bg-transparent py-2 pl-9 pr-3 text-sm outline-none"
            style={{ borderColor: "var(--border)" }}
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setGoldenOnly((g) => !g)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs ${
              goldenOnly ? "border-amber-400 bg-amber-400/15 text-amber-300" : ""
            }`}
            style={goldenOnly ? undefined : { borderColor: "var(--border)" }}
          >
            <Award className="h-3.5 w-3.5" />
            Golden Set Only
          </button>
          <span className="hidden font-mono text-xs sm:inline" style={{ color: "var(--muted)" }}>
            Navigate: <kbd className="rounded border px-1" style={{ borderColor: "var(--border)" }}>j</kbd> /{" "}
            <kbd className="rounded border px-1" style={{ borderColor: "var(--border)" }}>k</kbd>
          </span>
        </div>
      </div>

      {/* Split Table + Step Timeline */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div
          className="overflow-hidden rounded-xl border lg:col-span-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <div className="max-h-[640px] overflow-y-auto divide-y" style={{ borderColor: "var(--border)" }}>
            {filtered.map((s) => {
              const active = s.id === selectedId;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelectedId(s.id)}
                  className={`flex w-full flex-col gap-1.5 p-3.5 text-left transition-colors ${
                    active ? "bg-amber-500/10" : "hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">
                      {s.external_session_id || s.id.slice(0, 8)}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {s.is_golden && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                          GOLDEN
                        </span>
                      )}
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                        {s.stack_snapshot.reasoning_effort || "default"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs" style={{ color: "var(--muted)" }}>
                    <span>
                      {s.stack_snapshot.provider} · {s.stack_snapshot.model_id}
                    </span>
                    <span className="font-mono text-[11px]">
                      {s.created_at ? new Date(s.created_at).toLocaleTimeString() : ""}
                    </span>
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="p-6 text-center text-sm" style={{ color: "var(--muted)" }}>
                No matching sessions found.
              </p>
            )}
          </div>
        </div>

        <div
          className="space-y-5 rounded-xl border p-5 lg:col-span-7"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          {loadingDetail ? (
            <p className="p-6 text-center font-mono text-xs" style={{ color: "var(--muted)" }}>
              Loading OpenCassette v1.0 trace...
            </p>
          ) : filtered.length === 0 ? (
            <p className="p-6 text-center text-sm" style={{ color: "var(--muted)" }}>
              No sessions match the current filter. Clear the search query to inspect recorded cassettes.
            </p>
          ) : detail ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: "var(--border)" }}>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-mono text-base font-bold">
                      {detail.external_session_id || detail.id}
                    </h2>
                    {detail.is_golden && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                        <Award className="h-3 w-3" /> Golden Set
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-xs" style={{ color: "var(--muted)" }}>
                    {detail.stack_snapshot.provider} / {detail.stack_snapshot.model_id} · effort:{" "}
                    {detail.stack_snapshot.reasoning_effort || "n/a"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-3 font-mono text-xs">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5" /> {stats.steps} steps
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Cpu className="h-3.5 w-3.5" /> {stats.thinking} think tok
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {stats.latency}ms
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <DollarSign className="h-3.5 w-3.5" /> ${stats.cost.toFixed(4)}
                  </span>
                </div>
              </div>

              {/* StackSnapshot Hashes */}
              <div className="grid gap-2 rounded-lg border p-3 font-mono text-[11px] sm:grid-cols-2" style={{ borderColor: "var(--border)" }}>
                <div>
                  <span style={{ color: "var(--muted)" }}>system_prompt_hash: </span>
                  <span>{detail.stack_snapshot.system_prompt_hash || "n/a"}</span>
                </div>
                <div>
                  <span style={{ color: "var(--muted)" }}>tool_schema_hash: </span>
                  <span>{detail.stack_snapshot.tool_schema_hash || "n/a"}</span>
                </div>
              </div>

              {/* Step-by-Step Timeline */}
              <div className="space-y-3">
                {(detail.cassette?.steps || []).map((step) => (
                  <div
                    key={step.step_index}
                    className="rounded-lg border p-3.5"
                    style={{ borderColor: "var(--border)" }}
                  >
                    <div className="mb-2 flex items-center justify-between font-mono text-xs">
                      <span className="font-semibold uppercase">
                        Step {step.step_index} · {step.role}
                        {step.name ? ` (${step.name})` : ""}
                      </span>
                      <div className="flex items-center gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
                        {step.thinking_tokens ? <span>think: {step.thinking_tokens}t</span> : null}
                        {step.latency_ms ? <span>{step.latency_ms}ms</span> : null}
                      </div>
                    </div>

                    {step.content && (
                      <p className="text-sm whitespace-pre-wrap">{step.content}</p>
                    )}

                    {step.tool_calls && step.tool_calls.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {step.tool_calls.map((tc, i) => (
                          <div
                            key={tc.id || `${step.step_index}-${i}`}
                            className="flex items-center gap-2 rounded bg-black/25 px-2.5 py-1.5 font-mono text-xs"
                          >
                            <Terminal className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--accent-fg)" }} />
                            <span className="font-semibold">{tc.name}</span>
                            <span className="truncate" style={{ color: "var(--muted)" }}>
                              {JSON.stringify(tc.arguments || {})}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    {step.output !== undefined && step.output !== null && (
                      <pre className="mt-2 overflow-x-auto rounded bg-black/25 p-2 font-mono text-xs" style={{ color: "var(--muted)" }}>
                        {typeof step.output === "string" ? step.output : JSON.stringify(step.output, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm" style={{ color: "var(--muted)" }}>
              Select a session to inspect its recorded steps.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
