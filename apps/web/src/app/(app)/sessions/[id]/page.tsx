"use client";

import { useParams } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Button, Detail, DetailHeader, ErrorNote, Facts, Nums, SectionHead, Sep, SkeletonRows, Split, useToast } from "@/components/ui";
import { getSession, type SessionDetail, type Step } from "@/lib/api";
import { sessionTitle, useAgents } from "@/lib/data";
import { int, longTime, seconds, shortHash, shortId, usd } from "@/lib/format";
import { useQuery } from "@/lib/query";

const BAR_W = 180;

function firstLine(s: string | null | undefined, max = 140): string {
  const line = (s || "").trim().split("\n")[0] || "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function compact(v: unknown): string {
  if (v == null) return "";
  return typeof v === "string" ? v : JSON.stringify(v);
}

function pretty(v: unknown): string {
  if (v == null) return "";
  return typeof v === "string" ? v : JSON.stringify(v, null, 2);
}

type Block = { label?: string; text: string };

/** What a step shows when it is opened: tool-call arguments, tool output, or the full message. */
function expansion(s: Step): Block[] {
  const calls = s.tool_calls || [];
  const out: Block[] = [];
  if (calls.length) {
    calls.forEach((c) => out.push({ label: calls.length > 1 ? c.name : undefined, text: pretty(c.arguments ?? {}) }));
    if (s.content) out.push({ label: "message", text: s.content });
    return out;
  }
  if (s.role === "tool") return s.output != null ? [{ text: pretty(s.output) }] : [];
  const text = s.content || "";
  return text.length > 90 || text.includes("\n") ? [{ text }] : [];
}

function StepBody({ s, open }: { s: Step; open: boolean }) {
  const calls = s.tool_calls || [];
  if (calls.length) {
    const shown = calls.slice(0, 3).map((c) => c.name);
    return (
      <>
        <span className="mono">{shown.join("  ")}</span>
        {calls.length > 3 && <span className="fog s13"> +{calls.length - 3}</span>}
        {!open && (
          <span className="mono dim" style={{ marginLeft: 8 }}>
            {"{…}"}
          </span>
        )}
      </>
    );
  }
  if (s.role === "tool") {
    const preview = firstLine(compact(s.output), 80);
    return (
      <>
        <span className="mono">{s.name || "tool"}</span>
        {preview && <span className="fog s13" style={{ marginLeft: 12 }}>→ {preview}</span>}
      </>
    );
  }
  return <span>{firstLine(s.content) || <span className="fog">(empty)</span>}</span>;
}

function StepRow({ s, start, total, open, onToggle }: { s: Step; start: number; total: number; open: boolean; onToggle: () => void }) {
  const blocks = expansion(s);
  const canOpen = blocks.length > 0;
  const lat = s.latency_ms ?? 0;
  const showBar = total > 0 && lat > 0;
  return (
    <>
      <div
        role={canOpen ? "button" : undefined}
        tabIndex={canOpen ? 0 : undefined}
        aria-expanded={canOpen ? open : undefined}
        onClick={canOpen ? onToggle : undefined}
        onKeyDown={
          canOpen
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggle();
                }
              }
            : undefined
        }
        style={{
          display: "grid",
          gridTemplateColumns: `24px 84px minmax(0, 1fr) ${BAR_W}px 64px`,
          alignItems: "center",
          gap: 16,
          height: 44,
          borderBottom: "1px solid var(--line)",
          cursor: canOpen ? "pointer" : "default",
        }}
      >
        <span className="mono dim">{s.step_index}</span>
        <span className="fog s13">{s.role}</span>
        <span className="ell">
          <StepBody s={s} open={open} />
        </span>
        <span style={{ position: "relative", height: 6 }} aria-hidden="true">
          {showBar && (
            <i
              style={{
                position: "absolute",
                left: (start / total) * BAR_W,
                width: Math.max((lat / total) * BAR_W, 2),
                top: 0,
                bottom: 0,
                borderRadius: 3,
                background: open ? "var(--paper)" : "#3a3a36",
              }}
            />
          )}
        </span>
        <span className="fog s13 tn" style={{ textAlign: "right" }}>
          {lat > 0 ? seconds(lat) : ""}
        </span>
      </div>
      {open && canOpen && (
        <div style={{ padding: "12px 0 16px 124px", borderBottom: "1px solid var(--line)" }}>
          <pre className="code" style={{ padding: "12px 16px", lineHeight: "20px", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
            {blocks.map((b, i) => (
              <span key={i}>
                {i > 0 && "\n\n"}
                {b.label && <span className="c">{`// ${b.label}\n`}</span>}
                {b.text}
              </span>
            ))}
          </pre>
        </div>
      )}
    </>
  );
}

function CopyId({ text }: { text: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className="ib"
      aria-label="Copy session id"
      title="Copy session id"
      style={{ width: 24, height: 24, borderRadius: 6 }}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.show("Session id copied");
        } catch {
          toast.show("Couldn't copy. Select the id and copy it by hand.", { bad: true });
        }
      }}
    >
      <Icon name="copy" size={14} />
    </button>
  );
}

function sum(steps: Step[], pick: (s: Step) => number | null | undefined): number {
  return steps.reduce((n, s) => n + (pick(s) || 0), 0);
}

function SessionView({ s, agentName }: { s: SessionDetail; agentName?: string }) {
  const steps = useMemo(() => s.cassette.steps || [], [s]);
  // Short sessions open every step so the whole exchange is visible; long ones start closed.
  const [open, setOpen] = useState<Set<number>>(() => new Set(steps.length <= 8 ? steps.map((_, i) => i) : []));
  const toggle = (i: number) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });
  const snap = s.stack_snapshot || {};
  const totalLatency = sum(steps, (x) => x.latency_ms);
  const starts = useMemo(() => {
    let acc = 0;
    return steps.map((x) => {
      const at = acc;
      acc += x.latency_ms || 0;
      return at;
    });
  }, [steps]);

  const userMsg = steps.find((x) => x.role === "user" && x.content)?.content;
  const title = firstLine(userMsg, 120) || sessionTitle(s);
  const shownId = s.external_session_id || shortId(s.id);

  const meta: ReactNode[] = [];
  if (agentName) meta.push(<span key="a">{agentName}</span>);
  if (snap.provider) meta.push(<span key="p">{snap.provider}</span>);
  if (snap.model_id)
    meta.push(
      <span key="m" className="mono">
        {snap.model_id}
      </span>,
    );
  if (snap.reasoning_effort) meta.push(<span key="e">effort {snap.reasoning_effort}</span>);
  if (s.is_golden) meta.push(<span key="g">Golden</span>);

  return (
    <>
      <DetailHeader
        crumb={
          <>
            Session <span className="mono">{shownId}</span>
            <CopyId text={shownId} />
          </>
        }
        title={title}
        meta={meta.flatMap((m, i) => (i ? [<Sep key={`s${i}`} />, m] : [m]))}
        actions={
          <Button icon="replay" href={`/replay/new?agent=${s.agent_id}&session=${s.id}`}>
            Replay
          </Button>
        }
      />
      {(snap.system_prompt_hash || snap.tool_schema_hash) && (
        <p className="s13 fog" style={{ display: "flex", gap: 32, margin: "12px 0 0" }}>
          {snap.system_prompt_hash && (
            <span>
              System prompt <span className="mono mist" style={{ marginLeft: 6 }} title={snap.system_prompt_hash}>{shortHash(snap.system_prompt_hash)}</span>
            </span>
          )}
          {snap.tool_schema_hash && (
            <span>
              Tool schema <span className="mono mist" style={{ marginLeft: 6 }} title={snap.tool_schema_hash}>{shortHash(snap.tool_schema_hash)}</span>
            </span>
          )}
        </p>
      )}
      <Split
        aside={
          <>
            <Facts
              title="Recorded stack"
              rows={[
                ["Provider", snap.provider],
                ["Model", snap.model_id && <span className="mono">{snap.model_id}</span>],
                ["Reasoning effort", snap.reasoning_effort],
                ["Temperature", snap.temperature != null ? String(snap.temperature) : null],
                ["Region", snap.region],
                ["API version", snap.api_version],
                ["System fingerprint", snap.system_fingerprint && <span className="mono">{snap.system_fingerprint}</span>],
                ["SDK", snap.sdk_harness_version && <span className="mono">{snap.sdk_harness_version}</span>],
              ]}
              foot="What the provider reported when this session ran. Replay compares a new model against it."
            />
            <Facts
              title="Session"
              rows={[
                ["Agent", agentName],
                ["Recorded", longTime(s.created_at)],
                ["Kept until", longTime(s.expires_at)],
                ["Golden", s.is_golden ? "Yes" : "No"],
                ["Input tokens", int(sum(steps, (x) => x.input_tokens))],
                ["Output tokens", int(sum(steps, (x) => x.output_tokens))],
              ]}
            />
          </>
        }
      >
      <Nums
        items={[
          { label: "Steps", value: steps.length },
          { label: "Thinking tokens", value: int(sum(steps, (x) => x.thinking_tokens)) },
          { label: "Latency", value: seconds(totalLatency) },
          { label: "Cost", value: usd(sum(steps, (x) => x.cost_usd), 3) },
        ]}
      />
      <section aria-label="Steps">
        <SectionHead title="Steps" right={totalLatency > 0 ? `Bars show when each step ran in the ${seconds(totalLatency)} session` : undefined} />
        {steps.length === 0 ? (
          <p className="fog" style={{ margin: "12px 0 0" }}>
            This session has no recorded steps.
          </p>
        ) : (
          <div style={{ marginTop: 12, borderTop: "1px solid var(--rule)" }}>
            {steps.map((x, i) => (
              <StepRow
                key={i}
                s={x}
                start={starts[i]}
                total={totalLatency}
                open={open.has(i)}
                onToggle={() => toggle(i)}
              />
            ))}
          </div>
        )}
      </section>
      </Split>
    </>
  );
}

export default function SessionPage() {
  const { id } = useParams<{ id: string }>();
  const q = useQuery(id ? `session:${id}` : null, () => getSession(id), { staleMs: 60_000 });
  const agents = useAgents().data;
  const agentName = agents?.find((a) => a.id === q.data?.agent_id)?.name;

  return (
    <Detail>
      {q.error && !q.data ? (
        <ErrorNote error={q.error} onRetry={() => q.reload()} />
      ) : !q.data || q.data.id !== id ? (
        <SkeletonRows n={5} />
      ) : (
        <SessionView key={q.data.id} s={q.data} agentName={agentName} />
      )}
    </Detail>
  );
}
