"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, CenterEmpty, Detail, DetailHeader, Empty, ErrorNote, Facts, Nums, Sep, SkeletonRows, Split, Status, Tip, WriteButton } from "@/components/ui";
import { getCertificate, getReplay, type ApiError, type Certificate } from "@/lib/api";
import { useAgents, useLatestStacks } from "@/lib/data";
import { longTime, pct, signedMs, signedPct } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { VERDICT_RULE } from "../../shared";
import { IssueForm } from "./IssueForm";

export default function CertificatePage() {
  return (
    <Suspense fallback={<main className="dp" />}>
      <KeyedDetail />
    </Suspense>
  );
}

/**
 * Remount the detail when the agent or the ?from / ?issue link changes, so an open form,
 * typed values and the "form open" state never carry over to another agent.
 */
function KeyedDetail() {
  const { agentId } = useParams<{ agentId: string }>();
  const search = useSearchParams();
  return <CertificateDetail key={`${agentId}:${search.get("from") ?? ""}:${search.get("issue") ?? ""}`} />;
}

function signedPts(ratio: number): string {
  const v = Math.round(ratio * 1000) / 10;
  if (v === 0) return "0.0 pts";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} pts`;
}

function CertificateDetail() {
  const { agentId } = useParams<{ agentId: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const from = search.get("from");
  const agentsQ = useAgents();
  const agent = agentsQ.data?.find((a) => a.id === agentId);
  const stacks = useLatestStacks(agentsQ.data).data;
  const certQ = useQuery<Certificate | null>(`certs:one:${agentId}`, () =>
    getCertificate(agentId).catch((e: ApiError) => {
      if (e.status === 404) return null;
      throw e;
    }),
  );
  const replayQ = useQuery(from ? `replays:one:${from}` : null, () => getReplay(from!));
  const [formOpen, setFormOpen] = useState(!!from || search.get("issue") === "1");

  const closeForm = () => {
    setFormOpen(false);
    if (from || search.get("issue")) router.replace(`/protect/certificates/${agentId}`, { scroll: false });
  };

  const error = agentsQ.error || certQ.error;
  if (error)
    return (
      <Detail>
        <ErrorNote error={error} onRetry={() => (agentsQ.error ? agentsQ.reload() : certQ.reload())} />
      </Detail>
    );
  if (!agentsQ.data || certQ.loading)
    return (
      <Detail>
        <SkeletonRows n={4} />
      </Detail>
    );
  if (!agent) return <CenterEmpty text="This agent doesn't exist any more." action={<Button href="/protect/certificates">All certificates</Button>} />;

  const cert = certQ.data ?? null;

  if (formOpen) {
    if (from && replayQ.loading)
      return (
        <Detail>
          <SkeletonRows n={4} />
        </Detail>
      );
    return (
      <Detail>
        <DetailHeader crumb="Certificate" title="New certificate" meta={<span>{agent.name}</span>} />
        <IssueForm
          key={`${agent.id}:${replayQ.data?.id ?? ""}`}
          agent={agent}
          previous={cert}
          replay={replayQ.data ?? null}
          replayError={replayQ.error ?? null}
          currentModel={stacks?.[agent.id]?.model_id ?? null}
          onDone={closeForm}
        />
      </Detail>
    );
  }

  if (!cert)
    return (
      <Detail>
        <DetailHeader crumb="Certificate" title={agent.name} meta={<span>No certificate issued yet</span>} />
        <div style={{ marginTop: 40, maxWidth: "var(--block)" }}>
          <Empty
            text="Run a replay against the new model, then record the result here."
            action={
              <WriteButton variant="primary" onClick={() => setFormOpen(true)}>
                Issue certificate
              </WriteButton>
            }
          />
        </div>
      </Detail>
    );

  const go = cert.verdict === "GO";
  return (
    <Detail>
      <DetailHeader
        crumb="Certificate"
        title={`${cert.source_model} → ${cert.target_model}`}
        meta={
          <>
            {go ? (
              <span className="st" style={{ color: "var(--paper)" }}>
                <Icon name="check" size={16} />
                Go
              </span>
            ) : (
              <Status label="No go" bad />
            )}
            <Sep />
            <span>{agent.name}</span>
            <Sep />
            <span>issued {longTime(cert.issued_at)}</span>
          </>
        }
        actions={
          <>
            <Button onClick={() => window.print()}>Print</Button>
            <WriteButton variant="primary" onClick={() => setFormOpen(true)}>
              Issue new
            </WriteButton>
          </>
        }
      />
      <Split
        aside={
          <>
            <Facts
              title="What this certifies"
              rows={[
                ["Agent", agent.name],
                ["From", <span key="f" className="mono">{cert.source_model}</span>],
                ["To", <span key="t" className="mono">{cert.target_model}</span>],
                ["Verdict", go ? "Go" : "No go"],
                ["Current model", stacks?.[agent.id]?.model_id && <span className="mono">{stacks[agent.id]!.model_id}</span>],
              ]}
              foot={go ? "The new model behaved like the old one on recorded sessions, so it is safe to switch or to use as a fallback." : "The new model did not behave like the old one closely enough. Keep the current model, or replay again after a change."}
            />
            <Facts
              title="Next steps"
              rows={[]}
              foot={
                <div style={{ display: "grid", gap: 8 }}>
                  <Link href={`/protect/${agent.id}`}>Use {cert.target_model} as the fallback route →</Link>
                  <Link href={`/replay/new?agent=${agent.id}&model=${encodeURIComponent(cert.target_model)}`}>Replay again on {cert.target_model} →</Link>
                </div>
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
                pass^k <Tip title="pass^k">Share of replayed sessions where the new model passed on every one of k tries.</Tip>
              </>
            ),
            value: pct(cert.pass_k_rate),
          },
          {
            label: (
              <>
                Hijack rate <Tip title="Hijack rate">Change in how often a prompt injection takes over the agent, in percentage points. Lower is safer.</Tip>
              </>
            ),
            value: signedPts(cert.hijack_delta),
          },
          { label: "Cost", value: signedPct(cert.cost_delta_pct / 100) },
          { label: "Latency", value: signedMs(cert.latency_delta_ms) },
        ]}
      />
      <table className="tbl" style={{ marginTop: 40, maxWidth: "var(--block)", borderTop: "1px solid var(--rule)" }}>
        <tbody>
          <tr>
            <td className="fog" style={{ width: 200 }}>
              Verdict rule
            </td>
            <td>{VERDICT_RULE}</td>
          </tr>
          <tr>
            <td className="fog">Approved by</td>
            <td>{cert.approved_by}</td>
          </tr>
          <tr>
            <td className="fog">Issued at</td>
            <td>{longTime(cert.issued_at)}</td>
          </tr>
        </tbody>
      </table>
      <p className="cap" style={{ marginTop: 24, maxWidth: 760 }}>
        A certificate records replay results on the day it was issued. Issue a new one after each replay you want on record.
      </p>
      </Split>
    </Detail>
  );
}
