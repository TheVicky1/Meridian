"use client";

import { useMemo } from "react";
import { listDeprecations, type Agent, type Deprecation } from "@/lib/api";
import { useQuery } from "@/lib/query";

export type Retirement = Omit<Deprecation, "affected_sessions"> & {
  agents: { agent: Agent; sessions: number }[];
  sessions: number;
};

/** Route segment for a model retirement row under /alarms/monitors/. */
export const retirementSlug = (modelId: string) =>
  `model-${encodeURIComponent(modelId)}`;
export const slugModel = (slug: string) =>
  slug.startsWith("model-") ? decodeURIComponent(slug.slice(6)) : null;

/** Deprecations per agent, merged by model. Only models some agent still records sessions on. */
export function useRetirements(agents?: Agent[]) {
  const key = agents ? `deps:${agents.map((a) => a.id).join(",")}` : null;
  const q = useQuery(key, () =>
    Promise.all(
      agents!.map((a) =>
        listDeprecations(a.id).then(
          (items) => ({ agent: a, items }),
          () => ({ agent: a, items: [] as Deprecation[] }),
        ),
      ),
    ),
  );
  const rows = useMemo<Retirement[] | undefined>(() => {
    if (!q.data) return undefined;
    const byModel = new Map<string, Retirement>();
    for (const { agent, items } of q.data) {
      for (const d of items) {
        const r = byModel.get(d.model_id) ?? {
          model_id: d.model_id,
          provider: d.provider,
          retirement_date: d.retirement_date,
          recommended_replacement: d.recommended_replacement,
          severity: d.severity,
          agents: [],
          sessions: 0,
        };
        if (d.affected_sessions > 0)
          r.agents.push({ agent, sessions: d.affected_sessions });
        r.sessions += d.affected_sessions;
        byModel.set(d.model_id, r);
      }
    }
    return Array.from(byModel.values())
      .filter((r) => r.sessions > 0)
      .sort((a, b) => a.retirement_date.localeCompare(b.retirement_date));
  }, [q.data]);
  return { ...q, data: rows, perAgent: q.data };
}

/** "Jan 14, 2026" from "2026-01-14". */
export function day(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export const isPast = (date: string) =>
  new Date(`${date}T23:59:59Z`).getTime() < Date.now();
