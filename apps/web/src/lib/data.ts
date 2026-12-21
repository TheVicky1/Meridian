"use client";

import { useMemo } from "react";
import * as A from "./api";
import { parseTs } from "./format";
import { useQuery } from "./query";

/**
 * Fleet-wide reads. The API is per agent, so the Explorer fans out one request per agent
 * and merges the results; each list is cached under one key and shared by every pane.
 */

export function useOrg() {
  const q = useQuery("orgs", A.listOrgs, { staleMs: 60_000 });
  return { ...q, data: q.data?.[0] };
}

export function useAgents() {
  const org = useOrg();
  const orgId = org.data?.org_id;
  const q = useQuery(orgId ? `agents:${orgId}` : null, () => A.listAgents(orgId), { refreshMs: 30_000 });
  return { ...q, loading: org.loading || q.loading, error: org.error || q.error, org: org.data };
}

/** Newest first by real time; raw timestamp strings mix "T"/space forms and offsets. */
const ts = (v: string | null | undefined) => parseTs(v)?.getTime() ?? 0;

const idsKey = (agents?: A.Agent[]) => (agents || []).map((a) => a.id).join(",");

async function settle<T>(agents: A.Agent[], fn: (a: A.Agent) => Promise<T>): Promise<Record<string, T | null>> {
  const results = await Promise.allSettled(agents.map(fn));
  const out: Record<string, T | null> = {};
  agents.forEach((a, i) => {
    const r = results[i];
    out[a.id] = r.status === "fulfilled" ? r.value : null;
  });
  // If every call failed (API down), surface the error instead of an empty fleet.
  const firstErr = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
  if (agents.length > 0 && results.every((r) => r.status === "rejected") && firstErr) throw firstErr.reason;
  return out;
}

export function useFingerprints(agents?: A.Agent[]) {
  return useQuery(agents ? `fp:all:${idsKey(agents)}` : null, () => settle(agents!, (a) => A.getFingerprint(a.id)), {
    refreshMs: 60_000,
  });
}

export type AlarmRow = A.Alarm & { agent: A.Agent };

export function useAllAlarms(agents?: A.Agent[]) {
  const q = useQuery(agents ? `alarms:all:${idsKey(agents)}` : null, () => settle(agents!, (a) => A.listAlarms(a.id)), {
    refreshMs: 20_000,
  });
  const rows = useMemo<AlarmRow[] | undefined>(() => {
    if (!q.data || !agents) return undefined;
    return agents
      .flatMap((a) => (q.data![a.id] || []).map((al) => ({ ...al, agent: a })))
      .sort((x, y) => ts(y.started_at) - ts(x.started_at));
  }, [q.data, agents]);
  return { ...q, data: rows };
}

export type SessionRow = A.SessionSummary & { agent: A.Agent };

export function useAllSessions(agents?: A.Agent[], golden = false) {
  const q = useQuery(
    agents ? `sessions:all:${idsKey(agents)}:${golden ? "g" : "a"}` : null,
    () => settle(agents!, (a) => A.listSessions(a.id, { pageSize: 100, golden })),
    { refreshMs: 15_000 },
  );
  const rows = useMemo<SessionRow[] | undefined>(() => {
    if (!q.data || !agents) return undefined;
    return agents
      .flatMap((a) => (q.data![a.id]?.items || []).map((s) => ({ ...s, agent: a })))
      .sort((x, y) => ts(y.created_at) - ts(x.created_at));
  }, [q.data, agents]);
  const total = useMemo(
    () => (q.data ? Object.values(q.data).reduce((n, p) => n + (p?.total || 0), 0) : undefined),
    [q.data],
  );
  return { ...q, data: rows, total };
}

/** Sessions recorded in the last 24 hours, per agent. */
export function useSessionCounts24h(agents?: A.Agent[]) {
  return useQuery(
    agents ? `sessions24:${idsKey(agents)}` : null,
    () => settle(agents!, (a) => A.listSessions(a.id, { pageSize: 1, sinceHours: 24 }).then((p) => ({ total: p.total, latest: p.items[0] }))),
    { refreshMs: 30_000 },
  );
}

/** Latest model per agent, read from its newest session's stack snapshot. */
export function useLatestStacks(agents?: A.Agent[]) {
  return useQuery(
    agents ? `stack:${idsKey(agents)}` : null,
    () => settle(agents!, (a) => A.listSessions(a.id, { pageSize: 1 }).then((p) => p.items[0]?.stack_snapshot || null)),
    { staleMs: 60_000 },
  );
}

export type ReplayRow = A.Replay & { agent: A.Agent };

export function useAllReplays(agents?: A.Agent[]) {
  const q = useQuery(agents ? `replays:all:${idsKey(agents)}` : null, () => settle(agents!, (a) => A.listReplays(a.id)), {
    refreshMs: 10_000,
  });
  const rows = useMemo<ReplayRow[] | undefined>(() => {
    if (!q.data || !agents) return undefined;
    return agents
      .flatMap((a) => (q.data![a.id] || []).map((r) => ({ ...r, agent: a })))
      .sort((x, y) => ts(y.created_at) - ts(x.created_at));
  }, [q.data, agents]);
  return { ...q, data: rows };
}

export function useCertificates(agents?: A.Agent[]) {
  return useQuery(agents ? `certs:all:${idsKey(agents)}` : null, () =>
    settle(agents!, (a) =>
      A.getCertificate(a.id).catch((e: A.ApiError) => {
        if (e.status === 404) return null;
        throw e;
      }),
    ),
  );
}

export function useRules(agentId?: string) {
  return useQuery(agentId ? `rules:${agentId}` : null, () => A.listRules(agentId!));
}

/* ---------------- derived ---------------- */

/**
 * Stability, out of 100: how closely an agent's latest sessions match its own baseline.
 * 100 minus the mean relative change across the 8 behaviour axes (each capped at 100%).
 */
export function stability(fp: A.Fingerprint | null | undefined): number | null {
  if (!fp || fp.sample_count === 0) return null;
  const changes = A.AXES.map((axis) => {
    const base = fp.baseline_radar_8_axis[axis];
    const cur = fp.radar_8_axis[axis];
    if (base == null || cur == null) return 0;
    return Math.min(1, Math.abs(cur - base) / Math.max(Math.abs(base), 1e-6));
  });
  return 100 * (1 - changes.reduce((s, c) => s + c, 0) / changes.length);
}

/** Relative change per axis, current vs baseline (−0.7 = 70% lower). */
export function axisChange(fp: A.Fingerprint, axis: A.Axis): number {
  const base = fp.baseline_radar_8_axis[axis];
  const cur = fp.radar_8_axis[axis];
  if (base == null || cur == null) return 0;
  return (cur - base) / Math.max(Math.abs(base), 1e-6);
}

export type AgentStatus = { label: string; bad: boolean; key: "drift" | "fallback" | "rule" | "waiting" | "healthy" };

export function agentStatus(
  agent: A.Agent,
  openAlarms: number,
  fp: A.Fingerprint | null | undefined,
): AgentStatus {
  if (openAlarms > 0) return { label: "Drifting", bad: true, key: "drift" };
  if (agent.circuit_breaker_state === "TRIPPED") return { label: "On fallback", bad: true, key: "fallback" };
  if (fp && fp.rule_violations.total_violations > 0) return { label: "Rule broken", bad: true, key: "rule" };
  if (!fp || fp.sample_count === 0) return { label: "Waiting for sessions", bad: false, key: "waiting" };
  return { label: "Healthy", bad: false, key: "healthy" };
}

export function sessionTitle(s: { title?: string | null; external_session_id: string | null; id: string }): string {
  return s.title?.trim() || s.external_session_id || s.id;
}

export const MODE_LABEL: Record<A.ReplayMode, string> = {
  step_locked: "Step-locked",
  free_run: "Free run",
  what_if_grid: "What-if grid",
  attack_splice: "Attack splice",
};

export function replayStatusLabel(status: string): string {
  const s = status.toLowerCase();
  if (s === "completed" || s === "done") return "Done";
  if (s === "failed" || s === "error") return "Failed";
  if (s === "queued") return "Queued";
  if (s === "running") return "Running";
  return status;
}
