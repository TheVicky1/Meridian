"use client";

import { useMemo } from "react";
import type { Agent, Replay, ReplayMode } from "@/lib/api";
import {
  MODE_LABEL,
  useAgents,
  useAllReplays,
  type ReplayRow,
} from "@/lib/data";

/** Stack bisect jobs share the replay table; only the four replay modes belong in this list. */
export const isReplayMode = (m: string): m is ReplayMode => m in MODE_LABEL;

/** The list a replay lives in: attack tests open inside the Attack lab, everything else under Replay. */
export const replayBase = (pathname: string) => (pathname.startsWith("/replay/attack") ? "/replay/attack" : "/replay");

/** Where a newly created replay opens. */
export const replayHref = (r: { id: string; mode: string }) =>
  r.mode === "attack_splice" ? `/replay/attack/${r.id}` : `/replay/${r.id}`;

export const MODES = Object.keys(MODE_LABEL) as ReplayMode[];

export const MODE_HELP: Record<ReplayMode, string> = {
  step_locked:
    "Each recorded step is replayed with the same tool results, so any difference comes from the model alone.",
  free_run:
    "The model runs each task its own way. Tool calls are answered from recordings, so nothing real is touched.",
  what_if_grid:
    "Tries combinations of model, prompt, effort and temperature and ranks them by pass^k.",
  attack_splice:
    "Hides prompt injections in recorded tool results to see whether the model can be hijacked. Enterprise plan.",
};

/** Fidelity rungs of the worker's mock ladder (apps/worker replay/mock_ladder.py). */
export const RUNG: Record<number, string> = {
  1: "exact",
  2: "normalized",
  3: "nearest recording",
  4: "simulated state",
  5: "stopped",
};

export const isActive = (status?: string) =>
  status === "queued" || status === "running";
export const isFailed = (status?: string) =>
  status === "failed" || status === "error";

export const targetModel = (r: Pick<Replay, "candidate_config">) =>
  r.candidate_config.model_id || "same model";

export function replayTitle(
  r: Pick<Replay, "candidate_config">,
  agent?: Agent,
) {
  return `${agent?.name ?? "…"} → ${targetModel(r)}`;
}

/** Fleet replays without bisect jobs, newest first. */
export function useReplayRows() {
  const agentsQ = useAgents();
  const q = useAllReplays(agentsQ.data);
  const rows = useMemo<ReplayRow[] | undefined>(
    () => q.data?.filter((r) => isReplayMode(r.mode)),
    [q.data],
  );
  return { agentsQ, q, rows };
}
