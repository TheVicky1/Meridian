"use client";

import { useState, type ReactNode } from "react";
import { Detail, DetailHeader, ErrorNote, SkeletonRows, useToast, WriteButton } from "@/components/ui";
import { createCheckout, createPortal, getEntitlements } from "@/lib/api";
import { useAgents, useAllReplays } from "@/lib/data";
import { cap, int, parseTs } from "@/lib/format";
import { useQuery } from "@/lib/query";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function Meter({ label, hint, value, max, last }: { label: string; hint: string; value: number | null; max?: number; last?: boolean }) {
  const right: ReactNode =
    value == null ? "—" : max != null ? (
      <>
        {int(value)}
        <span className="fog"> of {int(max)}</span>
      </>
    ) : (
      value
    );
  return (
    <div style={{ padding: "20px 0", borderBottom: last ? "none" : "1px solid var(--line)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 24 }}>
        <div>
          <div>{label}</div>
          <div className="fog s13">{hint}</div>
        </div>
        <span className="tn">{right}</span>
      </div>
      {max != null && max > 0 && (
        <div className="meter" style={{ marginTop: 14 }} role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value ?? 0} aria-label={label}>
          <i style={{ width: `${Math.min(100, ((value ?? 0) / max) * 100)}%` }} />
        </div>
      )}
    </div>
  );
}

export default function PlanSettings() {
  const toast = useToast();
  const agentsQ = useAgents();
  const orgId = agentsQ.org?.org_id;
  const ent = useQuery(orgId ? `orgs:ent:${orgId}` : null, () => getEntitlements(orgId!));
  const replays = useAllReplays(agentsQ.data).data;
  const [pending, setPending] = useState<"portal" | "checkout" | null>(null);

  const now = new Date();
  const thisMonth = replays?.filter((r) => {
    const d = parseTs(r.created_at);
    return d && d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth();
  }).length;
  const resets = `${MONTHS[(now.getUTCMonth() + 1) % 12]} 1`;

  async function go(kind: "portal" | "checkout") {
    if (!orgId) return;
    setPending(kind);
    try {
      const url = kind === "portal" ? (await createPortal(orgId)).portal_url : (await createCheckout(orgId)).checkout_url;
      window.location.href = url;
    } catch (e) {
      toast.show((e as Error).message, { bad: true });
      setPending(null);
    }
  }

  const plan = ent.data;
  const error = agentsQ.error || ent.error;
  return (
    <Detail>
      <DetailHeader
        crumb="Settings"
        title="Plan & usage"
        meta={<span>{plan ? `${cap(plan.plan)} plan` : "…"}</span>}
        actions={
          plan && (
            <>
              <WriteButton onClick={() => void go("portal")} disabled={pending != null}>
                {pending === "portal" ? "Opening…" : "Billing portal"}
              </WriteButton>
              {plan.plan === "free" && (
                <WriteButton variant="primary" onClick={() => void go("checkout")} disabled={pending != null}>
                  {pending === "checkout" ? "Opening…" : "Upgrade"}
                </WriteButton>
              )}
            </>
          )
        }
      />
      {error ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={error} onRetry={() => (agentsQ.error ? agentsQ.reload() : ent.reload())} />
        </div>
      ) : !plan ? (
        <SkeletonRows n={3} />
      ) : (
        <>
          <div style={{ maxWidth: "var(--block)", marginTop: 40, borderTop: "1px solid var(--rule)" }}>
            <Meter label="Agents" hint="Agents sending sessions to Meridian" value={agentsQ.data?.length ?? null} max={plan.max_agents} />
            <Meter label="Replays this month" hint={`Resets on ${resets}`} value={thisMonth ?? null} max={plan.monthly_replay_limit} />
            <div style={{ padding: "20px 0", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <div>
                <div>Retention</div>
                <div className="fog s13">Sessions older than this are deleted</div>
              </div>
              <span className="tn">{plan.retention_days} days</span>
            </div>
          </div>
          {plan.plan !== "enterprise" && (
            <p className="cap" style={{ marginTop: 24 }}>
              Need more than {plan.max_agents} agents or a longer retention? Enterprise has no agent limit and keeps sessions for 365 days.
            </p>
          )}
        </>
      )}
    </Detail>
  );
}
