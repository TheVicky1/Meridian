"use client";

import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import { Button, CenterEmpty, Detail, DetailHeader, Dot, ErrorNote, Facts, Range, Select, Sep, SkeletonRows, Split, Toggle, useToast, WriteButton } from "@/components/ui";
import { updateBreaker, type Agent, type BreakerResult, type Certificate } from "@/lib/api";
import { useAgents, useCertificates } from "@/lib/data";
import { invalidate } from "@/lib/query";
import { FALLBACK_PROVIDERS, KNOWN_ROUTES } from "../shared";

const CUSTOM = "__custom";

export default function BreakerPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const agentsQ = useAgents();
  const certs = useCertificates(agentsQ.data).data;
  const listed = agentsQ.data?.find((a) => a.id === agentId);
  // The last save's response, kept outside the form so it survives the form remounting with
  // fresh values. It also fills in fallback_route when an older API leaves it out of the list.
  const [last, setLast] = useState<BreakerResult | null>(null);
  const lastHere = last?.agent_id === agentId ? last : null;
  const agent: Agent | undefined =
    listed && listed.fallback_route === undefined && lastHere ? { ...listed, fallback_route: lastHere.fallback_route } : listed;

  if (agentsQ.error)
    return (
      <Detail>
        <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
      </Detail>
    );
  if (!agentsQ.data)
    return (
      <Detail>
        <SkeletonRows n={4} />
      </Detail>
    );
  if (!agent) return <CenterEmpty text="This agent doesn't exist any more." action={<Button href="/protect">All breakers</Button>} />;

  const knownRoutes = Array.from(
    new Set([...KNOWN_ROUTES, ...agentsQ.data.map((a) => a.fallback_route).filter((r): r is string => !!r)]),
  );
  const savedKey = `${agent.id}:${agent.circuit_breaker_enabled}:${agent.circuit_breaker_state}:${agent.fallback_route}:${agent.canary_rollout_pct}`;

  return (
    <Detail>
      <DetailHeader crumb="Breaker" title={agent.name} meta={<BreakerMeta agent={agent} />} />
      <Split aside={<BreakerAside agent={agent} cert={certs?.[agent.id] || null} />}>
      <BreakerForm
        key={savedKey}
        agent={agent}
        cert={certs?.[agent.id] || null}
        knownRoutes={knownRoutes}
        warning={lastHere?.fallback_warning ?? null}
        onSaved={setLast}
      />
      </Split>
    </Detail>
  );
}

/** Side column: the breaker's current state and how failover works, in plain words. */
function BreakerAside({ agent, cert }: { agent: Agent; cert: Certificate | null }) {
  const tripped = agent.circuit_breaker_state === "TRIPPED";
  return (
    <>
      <Facts
        title="Right now"
        rows={[
          ["State", tripped ? "Tripped, traffic on fallback" : agent.circuit_breaker_enabled ? "Closed, traffic on primary" : "Off"],
          ["Primary", agent.default_provider],
          ["Fallback route", agent.fallback_route ? <span className="mono">{agent.fallback_route}</span> : "None"],
          ["Canary back to primary", `${agent.canary_rollout_pct ?? 0}%`],
          ["Migration certificate", cert ? `${cert.verdict === "GO" ? "Go" : "No go"} · ${cert.source_model} → ${cert.target_model}` : "None"],
        ]}
      />
      <Facts
        title="How it works"
        rows={[]}
        foot={
          <div style={{ display: "grid", gap: 8 }}>
            <span>When the primary provider keeps failing, the breaker trips and the proxy sends traffic to the fallback route.</span>
            <span>While tripped, a small canary share still goes to the primary so Meridian can tell when it has recovered.</span>
            <span>A Go certificate for the fallback model means a replay showed it behaves like the primary.</span>
          </div>
        }
      />
    </>
  );
}

function BreakerMeta({ agent }: { agent: Agent }) {
  if (agent.circuit_breaker_state === "TRIPPED")
    return (
      <>
        <span className="st" style={{ color: "var(--paper)" }}>
          <Dot />
          Tripped
        </span>
        <Sep />
        {agent.fallback_route ? (
          <span>
            traffic is on <span className="mono">{agent.fallback_route}</span>
          </span>
        ) : (
          <span>no fallback route set, traffic stays on {agent.default_provider}</span>
        )}
      </>
    );
  return (
    <>
      <span>{agent.circuit_breaker_enabled ? "Closed" : "Off"}</span>
      <Sep />
      <span>{agent.circuit_breaker_enabled ? `traffic is on ${agent.default_provider}` : "auto-failover is switched off"}</span>
    </>
  );
}

type Draft = { enabled: boolean; route: string; canary: number };

function BreakerForm({
  agent,
  cert,
  knownRoutes,
  warning,
  onSaved,
}: {
  agent: Agent;
  cert: Certificate | null;
  knownRoutes: string[];
  warning: string | null;
  onSaved: (res: BreakerResult) => void;
}) {
  const toast = useToast();
  const saved: Draft = { enabled: agent.circuit_breaker_enabled, route: agent.fallback_route || "", canary: agent.canary_rollout_pct };
  const [draft, setDraft] = useState<Draft>(saved);
  const [custom, setCustom] = useState(false);
  const [pending, setPending] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);

  const changed = useMemo(
    () => ({
      enabled: draft.enabled !== saved.enabled,
      route: draft.route.trim() !== saved.route,
      canary: draft.canary !== saved.canary,
    }),
    [draft, saved.enabled, saved.route, saved.canary],
  );
  const nChanged = Object.values(changed).filter(Boolean).length;
  const tripped = agent.circuit_breaker_state === "TRIPPED";

  const routeOptions = [
    ...(saved.route ? [] : [{ value: "", label: "Choose a route" }]),
    ...knownRoutes.map((r) => ({ value: r, label: r.replace("/", " / ") })),
    { value: CUSTOM, label: "Custom route…" },
  ];
  const selectValue = custom || (draft.route && !knownRoutes.includes(draft.route)) ? CUSTOM : draft.route;

  const routeModel = draft.route.split("/")[1];
  const covered = cert && cert.verdict === "GO" && routeModel && cert.target_model === routeModel;

  async function post(body: Parameters<typeof updateBreaker>[1], okText: string, undoBody?: Parameters<typeof updateBreaker>[1]) {
    setPending(true);
    try {
      const res = await updateBreaker(agent.id, body);
      onSaved(res);
      toast.show(okText, undoBody ? { undo: () => void post(undoBody, "Change undone") } : undefined);
      invalidate("agents:");
    } catch (e) {
      toast.show((e as Error).message, { bad: true });
    } finally {
      setPending(false);
    }
  }

  function save() {
    const route = draft.route.trim();
    if (changed.route) {
      const [provider, model] = route.split("/");
      if (!model || !FALLBACK_PROVIDERS.includes(provider as (typeof FALLBACK_PROVIDERS)[number])) {
        setRouteError(`Use provider/model, with provider one of ${FALLBACK_PROVIDERS.join(", ")}.`);
        return;
      }
    }
    setRouteError(null);
    const body: Parameters<typeof updateBreaker>[1] = {};
    const undo: Parameters<typeof updateBreaker>[1] = {};
    if (changed.enabled) {
      body.circuit_breaker_enabled = draft.enabled;
      undo.circuit_breaker_enabled = saved.enabled;
    }
    if (changed.route) {
      body.fallback_route = route;
      // The API can't clear a route, so undo only restores one that existed.
      if (saved.route) undo.fallback_route = saved.route;
    }
    if (changed.canary) {
      body.canary_rollout_pct = draft.canary;
      undo.canary_rollout_pct = saved.canary;
    }
    void post(body, "Breaker settings saved", Object.keys(undo).length ? undo : undefined);
  }

  return (
    <>
      {warning && (
        <div className="note" style={{ marginTop: 32, maxWidth: "var(--block)" }}>
          <Icon name="info" size={16} />
          <span>{warning}</span>
        </div>
      )}
      <div style={{ maxWidth: "var(--block)", marginTop: warning ? 24 : 40, borderTop: "1px solid var(--rule)" }}>
        <div className="fieldrow">
          <div>
            <div>Auto-failover</div>
            <div className="fog s13">Move traffic to the fallback route when the breaker trips.</div>
          </div>
          <Toggle label="Auto-failover" checked={draft.enabled} onChange={(v) => setDraft({ ...draft, enabled: v })} />
        </div>

        <div className="fieldrow" style={{ alignItems: "flex-start" }}>
          <div style={{ paddingTop: 10 }}>
            <div>Fallback route</div>
            <div className="fog s13">
              {covered ? (
                <>
                  Covered by the{" "}
                  <span className="mono">
                    {cert.source_model} → {cert.target_model}
                  </span>{" "}
                  certificate.
                </>
              ) : (
                "Where traffic goes while the breaker is tripped."
              )}
            </div>
          </div>
          <div style={{ width: 280, flex: "none", display: "grid", gap: 8 }}>
            <Select
              label="Fallback route"
              mono
              value={selectValue}
              options={routeOptions}
              onChange={(v) => {
                setRouteError(null);
                if (v === CUSTOM) {
                  setCustom(true);
                  return;
                }
                setCustom(false);
                setDraft({ ...draft, route: v });
              }}
            />
            {selectValue === CUSTOM && (
              <input
                className="inp mono"
                aria-label="Custom fallback route"
                placeholder="openai/gpt-5.2"
                value={draft.route}
                autoFocus
                onChange={(e) => setDraft({ ...draft, route: e.target.value })}
              />
            )}
            {routeError && <p className="err" style={{ margin: 0 }}>{routeError}</p>}
          </div>
        </div>

        <div className="fieldrow" style={{ display: "block" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 24 }}>
            <div>
              <div>Canary back to primary</div>
              <div className="fog s13">
                Share of traffic sent back to {agent.default_provider} while tripped, to test whether it has recovered.
              </div>
            </div>
            <span className="tn">{draft.canary}%</span>
          </div>
          <div style={{ marginTop: 16 }}>
            <Range label="Canary back to primary" min={0} max={100} value={draft.canary} onChange={(v) => setDraft({ ...draft, canary: v })} />
          </div>
        </div>
      </div>

      <div style={{ maxWidth: "var(--block)", display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 24 }}>
        <WriteButton
          disabled={!tripped || pending}
          title={tripped ? "Close the breaker and send traffic back to the primary model" : "The breaker is closed"}
          onClick={() => void post({ circuit_breaker_state: "CLOSED" }, `Breaker reset. Traffic is back on ${agent.default_provider}.`, { circuit_breaker_state: "TRIPPED" })}
        >
          Reset breaker
        </WriteButton>
        <span className="acts">
          {nChanged > 0 && (
            <span className="fog s13" style={{ marginRight: 8 }}>
              {nChanged} unsaved {nChanged === 1 ? "change" : "changes"}
            </span>
          )}
          <WriteButton variant="primary" disabled={nChanged === 0 || pending} onClick={save}>
            {pending ? "Saving…" : "Save"}
          </WriteButton>
        </span>
      </div>
    </>
  );
}
