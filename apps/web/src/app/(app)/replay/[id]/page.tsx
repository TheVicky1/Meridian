"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Button,
  CenterEmpty,
  Detail,
  DetailHeader,
  ErrorNote,
  Nums,
  Sep,
  SkeletonRows,
  Status,
  Tip,
  useToast,
  WriteButton,
  Facts,
  Split,
} from "@/components/ui";
import {
  ApiError,
  createReplay,
  getReplay,
  type Replay,
  type TrajectoryItem,
} from "@/lib/api";
import { MODE_LABEL, useAgents } from "@/lib/data";
import { longTime, pct, shortId, signedMs } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";
import { friendlyError } from "../../alarms/alarmUtil";
import {
  isActive,
  isFailed,
  isReplayMode,
  RUNG,
  replayBase,
  replayTitle,
  targetModel,
} from "../replayUtil";

const CERT_THRESHOLD = 0.85;

function signedUsd(n: number | null): string {
  if (n == null) return "—";
  if (Math.abs(n) < 0.005) return "$0.00";
  return `${n > 0 ? "+" : "−"}$${Math.abs(n).toFixed(2)}`;
}

function firstDivergence(r: Replay): number | null {
  if (r.first_divergence_step != null) return r.first_divergence_step;
  return (
    r.trajectory_diff.find((t) => t.status === "diverged")?.step_index ?? null
  );
}

function ResultCell({ t, first }: { t: TrajectoryItem; first: boolean }) {
  if (t.status === "diverged" && first)
    return (
      <span className="st">
        <Status label="Diverged" bad />
        <span className="fog s13">first divergence</span>
      </span>
    );
  return (
    <Status
      label={
        t.status === "matched"
          ? "Matched"
          : t.status === "similar"
            ? "Similar"
            : "Diverged"
      }
    />
  );
}

function Trajectory({ r }: { r: Replay }) {
  const first = firstDivergence(r);
  const firstRow = r.trajectory_diff.find(
    (t) => t.status === "diverged" && (first == null || t.step_index === first),
  );
  const candidate = targetModel(r);
  return (
    <section aria-label="Trajectory">
      <div className="sh">
        <b>Trajectory</b>
      </div>
      <p className="cap">
        {isActive(r.status)
          ? "Steps appear here when the replay finishes."
          : r.trajectory_diff.length === 0
            ? "No step-by-step comparison was recorded for this replay."
            : first != null
              ? `First divergence at step ${first}${firstRow?.detail ? `: ${firstRow.detail.replace(/\.$/, "").toLowerCase()}` : ""}.`
              : "No divergence. Every compared step matched the recording."}
      </p>
      {r.trajectory_diff.length > 0 && (
        <table className="tbl">
          <thead>
            <tr>
              <th style={{ width: 64 }}>Step</th>
              <th>Baseline</th>
              <th>{candidate === "same model" ? "Candidate" : candidate}</th>
              <th>Compared by</th>
              <th className="pl">Result</th>
            </tr>
          </thead>
          <tbody>
            {r.trajectory_diff.map((t) => (
              <tr key={t.step_index} title={t.detail}>
                <td className="fog tn">{t.step_index}</td>
                <td className="mono">{t.baseline_tool ?? "—"}</td>
                <td
                  className="mono"
                  style={{
                    color:
                      t.candidate_tool === t.baseline_tool
                        ? "var(--mist)"
                        : "var(--paper)",
                  }}
                >
                  {t.candidate_tool ?? "—"}
                </td>
                <td className="fog">
                  {RUNG[t.fidelity_rung] ?? `rung ${t.fidelity_rung}`}
                </td>
                <td className="pl">
                  <ResultCell t={t} first={t === firstRow} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function RunAgain({ r }: { r: Replay }) {
  const router = useRouter();
  // Stay in the list the user came from (Attack lab or Replay).
  const base = replayBase(usePathname());
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const run = async () => {
    if (!isReplayMode(r.mode)) return;
    setPending(true);
    try {
      const next = await createReplay(r.agent_id, {
        mode: r.mode,
        candidate_config: r.candidate_config,
        repeat_n: r.repeat_n,
      });
      invalidate("replays:");
      toast.show(`Replay ${shortId(next.id)} started`);
      router.push(`${base}/${next.id}`);
    } catch (e) {
      toast.show(friendlyError(e), { bad: true });
    } finally {
      setPending(false);
    }
  };
  return (
    <WriteButton disabled={pending} onClick={run}>
      {pending ? "Starting…" : "Run again"}
    </WriteButton>
  );
}

export default function ReplayDetailPage() {
  const { id } = useParams<{ id: string }>();
  const base = replayBase(usePathname());
  const agents = useAgents().data;
  const [live, setLive] = useState(false);
  const q = useQuery(`replays:one:${id}`, () => getReplay(id), {
    refreshMs: live ? 3000 : undefined,
  });
  const r = q.data;
  useEffect(() => setLive(isActive(r?.status)), [r?.status]);

  if (q.error && !r) {
    if (q.error instanceof ApiError && q.error.status === 404)
      return (
        <CenterEmpty
          text="This replay doesn’t exist."
          action={<Button href={base}>{base === "/replay/attack" ? "Attack lab" : "All replays"}</Button>}
        />
      );
    return (
      <Detail>
        <ErrorNote error={q.error} onRetry={() => q.reload()} />
      </Detail>
    );
  }
  if (!r)
    return (
      <Detail>
        <SkeletonRows n={3} />
      </Detail>
    );

  const agent = agents?.find((a) => a.id === r.agent_id);
  const mode = isReplayMode(r.mode) ? MODE_LABEL[r.mode] : r.mode;
  const done = !isActive(r.status) && !isFailed(r.status);
  const certifiable =
    done && r.pass_k_rate != null && r.pass_k_rate >= CERT_THRESHOLD;

  return (
    <Detail>
      <DetailHeader
        crumb={
          <>
            Replay <span className="mono">{shortId(r.id)}</span>
          </>
        }
        title={replayTitle(r, agent)}
        meta={
          <>
            {isFailed(r.status) && (
              <>
                <span style={{ color: "var(--paper)" }}>
                  <Status label="Failed" bad />
                </span>
                <Sep />
              </>
            )}
            {isActive(r.status) && (
              <>
                <span className="st" style={{ color: "var(--paper)" }}>
                  <i className="live" />
                  {r.status === "queued" ? "Queued" : "Running"}
                </span>
                <Sep />
              </>
            )}
            {mode}
            <Sep />k {r.repeat_n}
            <Sep />
            started {longTime(r.created_at)}
          </>
        }
        actions={
          <>
            <RunAgain r={r} />
            {certifiable && (
              <Button
                variant="primary"
                href={`/protect/certificates/${r.agent_id}?from=${r.id}`}
              >
                Issue certificate
              </Button>
            )}
          </>
        }
      />
      <Split
        aside={
          <>
            <Facts
              title="Candidate"
              rows={[
                ["Provider", r.candidate_config.provider],
                ["Model", r.candidate_config.model_id && <span className="mono">{r.candidate_config.model_id}</span>],
                ["Reasoning effort", r.candidate_config.reasoning_effort],
                ["Temperature", r.candidate_config.temperature != null ? String(r.candidate_config.temperature) : null],
                ["Prompt override", r.candidate_config.system_prompt_override ? "Yes" : null],
              ]}
            />
            <Facts
              title="Run"
              rows={[
                ["Agent", agent?.name],
                ["Mode", mode],
                ["Runs per session (k)", String(r.repeat_n)],
                ["Status", r.status],
                ["Started", longTime(r.created_at)],
                ["First divergence", r.first_divergence_step != null ? `step ${r.first_divergence_step}` : "none"],
              ]}
              foot={
                certifiable
                  ? "pass^k is above 85%, so this replay can back a migration certificate."
                  : done
                    ? "A migration certificate needs pass^k of 85% or more."
                    : undefined
              }
            />
          </>
        }
      >
      <Nums
        items={[
          {
            label: (
              <>
                pass^k
                <Tip title="pass^k">
                  Each session runs k times and passes only if every run behaves
                  like the recording. A certificate needs 85% or more.
                </Tip>
              </>
            ),
            value: pct(r.pass_k_rate),
          },
          {
            label: (
              <>
                Mock fidelity
                <Tip title="Mock fidelity">
                  During a replay, tool calls are answered from recordings. 100%
                  means every answer was an exact recorded match; lower means
                  Meridian had to approximate.
                </Tip>
              </>
            ),
            value: pct(r.avg_fidelity_score),
          },
          {
            label: "Cost per 1k sessions",
            value: signedUsd(
              r.cost_delta_usd == null ? null : r.cost_delta_usd * 1000,
            ),
          },
          { label: "Latency", value: signedMs(r.latency_delta_ms) },
        ]}
      />
      <div
        className="fog s13"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 32,
          marginTop: 16,
          maxWidth: "var(--block)",
        }}
      >
        <p style={{ margin: 0 }}>
          <span style={{ color: "var(--paper)" }}>pass^k</span> is the share of
          sessions where{" "}
          {r.repeat_n === 1 ? "the run" : `all ${r.repeat_n} runs`} passed.
        </p>
        <p style={{ margin: 0 }}>
          <span style={{ color: "var(--paper)" }}>Mock fidelity</span> is how
          closely mocked tool results matched the recorded ones.
        </p>
      </div>
      <Trajectory r={r} />
      </Split>
    </Detail>
  );
}
