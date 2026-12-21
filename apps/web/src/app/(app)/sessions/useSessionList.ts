"use client";

import { useSearchParams } from "next/navigation";
import { useMemo } from "react";
import { useAgents, useAllSessions } from "@/lib/data";

/** Filters live in the URL (?agent=…&golden=1) so a filtered list can be shared. */
export function useSessionFilters() {
  const sp = useSearchParams();
  const agentId = sp.get("agent") || "";
  const golden = sp.get("golden") === "1";
  return { agentId, golden, qs: buildQs(agentId, golden) };
}

export function buildQs(agentId: string, golden: boolean): string {
  const q = new URLSearchParams();
  if (agentId) q.set("agent", agentId);
  if (golden) q.set("golden", "1");
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** Sessions across the fleet (or one agent), newest first. Shared by the list and /sessions. */
export function useSessionList() {
  const { agentId, golden, qs } = useSessionFilters();
  const agentsQ = useAgents();
  const scoped = useMemo(
    () => (agentsQ.data && agentId ? agentsQ.data.filter((a) => a.id === agentId) : agentsQ.data),
    [agentsQ.data, agentId],
  );
  const sessionsQ = useAllSessions(scoped, golden);
  return {
    agents: agentsQ.data,
    agentId,
    golden,
    qs,
    sessions: sessionsQ.data,
    total: sessionsQ.total,
    loading: agentsQ.loading || sessionsQ.loading,
    error: agentsQ.error || sessionsQ.error,
    reload: () => (agentsQ.error ? agentsQ.reload() : sessionsQ.reload()),
  };
}
