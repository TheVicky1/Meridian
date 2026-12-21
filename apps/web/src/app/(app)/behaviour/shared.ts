"use client";

import { useMemo } from "react";
import { AXES, type Axis, type Fingerprint } from "@/lib/api";
import { axisChange, useAgents, useAllAlarms, useFingerprints } from "@/lib/data";

/** Changes inside ±15% are treated as normal wobble between sessions (the shaded band). */
export const NOISE_BAND = 0.15;

export function shiftedAxes(fp: Fingerprint): { axis: Axis; change: number }[] {
  return AXES.map((axis) => ({ axis, change: axisChange(fp, axis) }))
    .filter((x) => Math.abs(x.change) >= NOISE_BAND)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
}

export function brokenRules(fp: Fingerprint): number {
  return Object.values(fp.rule_violations.by_rule).filter((n) => n > 0).length;
}

/** Agents, their fingerprints and open alarms, shared by the list and the detail. */
export function useBehaviourData() {
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const fpsQ = useFingerprints(agents);
  const alarms = useAllAlarms(agents).data;
  const openByAgent = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of alarms || []) if (a.status === "open") m[a.agent_id] = (m[a.agent_id] || 0) + 1;
    return m;
  }, [alarms]);
  return { agentsQ, agents, fpsQ, fps: fpsQ.data, openByAgent };
}
