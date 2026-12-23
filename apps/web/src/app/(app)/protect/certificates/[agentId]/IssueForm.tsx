"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, useToast, WriteButton } from "@/components/ui";
import { issueCertificate, type Agent, type Certificate, type Replay } from "@/lib/api";
import { MODE_LABEL } from "@/lib/data";
import { shortId, usd } from "@/lib/format";
import { invalidate } from "@/lib/query";
import { VERDICT_RULE, verdictFor } from "../../shared";

type Values = { source: string; target: string; passK: string; hijack: string; cost: string; latency: string };

function initial(previous: Certificate | null, replay: Replay | null, currentModel: string | null): Values {
  if (replay)
    return {
      source: previous?.source_model || currentModel || "",
      target: replay.candidate_config.model_id || "",
      passK: replay.pass_k_rate != null ? String(Math.round(replay.pass_k_rate * 1000) / 10) : "",
      hijack: "",
      // The replay measures cost in dollars per session, not percent; the user enters the percent.
      cost: "",
      latency: replay.latency_delta_ms != null ? String(replay.latency_delta_ms) : "",
    };
  return { source: previous?.target_model || currentModel || "", target: "", passK: "", hijack: "", cost: "", latency: "" };
}

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export function IssueForm({
  agent,
  previous,
  replay,
  replayError,
  currentModel,
  onDone,
}: {
  agent: Agent;
  previous: Certificate | null;
  replay: Replay | null;
  replayError: Error | null;
  currentModel: string | null;
  onDone: () => void;
}) {
  const toast = useToast();
  const [v, setV] = useState<Values>(() => initial(previous, replay, currentModel));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  const passK = num(v.passK);
  const hijack = num(v.hijack);
  const cost = num(v.cost);
  const latency = num(v.latency);
  const complete = v.source.trim() && v.target.trim() && [passK, hijack, cost, latency].every((n) => !Number.isNaN(n));
  const preview = !Number.isNaN(passK) && !Number.isNaN(hijack) ? verdictFor(passK / 100, hijack / 100) : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!complete) {
      setError("Fill in every field. Use negative numbers for a drop.");
      return;
    }
    if (passK < 0 || passK > 100) return setError("pass^k is a percentage between 0 and 100.");
    if (hijack < -100 || hijack > 100) return setError("Hijack change is in points, between −100 and +100.");
    setError(null);
    setPending(true);
    try {
      const cert = await issueCertificate(agent.id, {
        source_model: v.source.trim(),
        target_model: v.target.trim(),
        pass_k_rate: passK / 100,
        hijack_delta: hijack / 100,
        cost_delta_pct: cost,
        latency_delta_ms: Math.round(latency),
      });
      toast.show(`Certificate issued: ${cert.verdict === "GO" ? "Go" : "No go"}`);
      invalidate("certs:");
      onDone();
    } catch (err) {
      toast.show((err as Error).message, { bad: true });
    } finally {
      setPending(false);
    }
  }

  const row = (label: string, hint: string, k: keyof Values, opts: { mono?: boolean; unit?: string; placeholder: string }) => (
    <div className="fieldrow">
      <label htmlFor={`cert-${k}`} style={{ minWidth: 0 }}>
        <div>{label}</div>
        <div className="fog s13">{hint}</div>
      </label>
      <div style={{ width: 280, flex: "none", display: "flex", alignItems: "center", gap: 8 }}>
        <input
          id={`cert-${k}`}
          className={`inp ${opts.mono ? "mono" : "tn"}`}
          inputMode={opts.mono ? undefined : "decimal"}
          value={v[k]}
          placeholder={opts.placeholder}
          onChange={set(k)}
        />
        {opts.unit && (
          <span className="fog s13" style={{ width: 28, flex: "none" }}>
            {opts.unit}
          </span>
        )}
      </div>
    </div>
  );

  return (
    <form onSubmit={submit} style={{ maxWidth: "var(--block)" }}>
      {replay && (
        <div className="note" style={{ marginTop: 32 }}>
          <Icon name="info" size={16} />
          <span>
            Prefilled from replay <span className="mono">{shortId(replay.id)}</span> ({MODE_LABEL[replay.mode]}, k {replay.repeat_n}). It measured cost
            as {usd(replay.cost_delta_usd)} per session, so enter the cost change as a percent yourself.
          </span>
        </div>
      )}
      {replayError && (
        <div className="note" style={{ marginTop: 32 }}>
          <Icon name="alert" size={16} />
          <span>Couldn&apos;t load that replay ({replayError.message}). Enter the results by hand.</span>
        </div>
      )}
      <div style={{ marginTop: replay || replayError ? 24 : 40, borderTop: "1px solid var(--rule)" }}>
        {row("Source model", "The model the agent runs on today.", "source", { mono: true, placeholder: "gpt-4o" })}
        {row("Target model", "The model you want to switch to.", "target", { mono: true, placeholder: "gpt-5.2" })}
        {row("pass^k", "Share of replayed sessions that passed on every one of k tries.", "passK", { unit: "%", placeholder: "94" })}
        {row("Hijack rate change", "Attack-lab hijack rate, target minus source. Negative is safer.", "hijack", { unit: "pts", placeholder: "-2.0" })}
        {row("Cost change", "Cost per session, target versus source.", "cost", { unit: "%", placeholder: "-12" })}
        {row("Latency change", "Latency per session, target versus source.", "latency", { unit: "ms", placeholder: "-180" })}
      </div>
      {error && <p className="err">{error}</p>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, marginTop: 24 }}>
        <span className="fog s13">
          {preview ? (
            <>
              Verdict if issued: <span style={{ color: "var(--paper)" }}>{preview === "GO" ? "Go" : "No go"}</span>.{" "}
            </>
          ) : null}
          {VERDICT_RULE}.
        </span>
        <span className="acts">
          <Button variant="ghost" onClick={onDone} disabled={pending}>
            Cancel
          </Button>
          <WriteButton variant="primary" type="submit" disabled={pending}>
            {pending ? "Issuing…" : "Issue certificate"}
          </WriteButton>
        </span>
      </div>
    </form>
  );
}
