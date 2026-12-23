"use client";

import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { Icon } from "@/components/icons";
import { Copy, Detail, DetailHeader, Field, Select, useToast, WriteButton } from "@/components/ui";
import {
  ApiError,
  createAgent,
  importTrace,
  listSessions,
  PROVIDERS,
  PROXY_BASE_URL,
  type CreatedAgent,
  type ImportSource,
  type Org,
  type Provider,
} from "@/lib/api";
import { useOrg } from "@/lib/data";
import { cap, plural } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";

/* ---------------- connect details ---------------- */

/**
 * The API returns proxy_base_url = <host>/a/<agent_id>/<provider>/v1. The proxy serves
 * /a/<id>/openai/v1/*, /a/<id>/anthropic/v1/* and /a/<id>/gemini/v1beta/*, and each SDK
 * appends a different part of that path itself, so build the env var per provider.
 */
function agentRoot(c: CreatedAgent): string {
  return c.proxy_base_url.replace(/\/[^/]+\/v1\/?$/, "");
}

type EnvLine = { comment?: string; key?: string; value?: string };

function envLines(c: CreatedAgent): EnvLine[] {
  const root = agentRoot(c);
  const base: Partial<Record<Provider, EnvLine>> = {
    openai: { key: "OPENAI_BASE_URL", value: `${root}/openai/v1` },
    anthropic: { key: "ANTHROPIC_BASE_URL", value: `${root}/anthropic` },
    gemini: { key: "GOOGLE_GEMINI_BASE_URL", value: `${root}/gemini` },
  };
  const line = base[c.default_provider];
  return [
    line || { comment: `# The gateway proxies the OpenAI, Anthropic and Gemini APIs. Import ${c.default_provider} traces below.` },
    { key: "MERIDIAN_TOKEN", value: c.ingestion_token },
  ];
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function createError(e: unknown, org?: Org): ReactNode {
  if (e instanceof ApiError && e.status === 402)
    return (
      <>
        Your {org ? cap(org.plan) : ""} plan allows {org ? plural(org.max_agents, "agent") : "no more agents"} and all are in use.{" "}
        <Link href="/settings/plan" style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>
          See plans
        </Link>{" "}
        to add more.
      </>
    );
  return e instanceof Error ? e.message : "Couldn't add the agent.";
}

/* ---------------- steps ---------------- */

function StepMark({ n, state }: { n: number; state: "todo" | "on" | "done" }) {
  return <span className={`sn ${state === "todo" ? "" : state}`}>{state === "done" ? <Icon name="check" size={14} /> : n}</span>;
}

function NameStep({ onCreated }: { onCreated: (c: CreatedAgent) => void }) {
  const org = useOrg();
  const toast = useToast();
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<Provider>("anthropic");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ReactNode>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org.data || !name.trim()) return;
    setPending(true);
    setError(null);
    try {
      const created = await createAgent({ org_id: org.data.org_id, name: name.trim(), default_provider: provider, proxy_base_host: PROXY_BASE_URL });
      invalidate("agents:");
      toast.show(`${created.name} added`);
      onCreated(created);
    } catch (err) {
      setError(createError(err, org.data));
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 220px", gap: 16 }}>
        <Field label="Name">
          <input className="inp" value={name} onChange={(e) => setName(e.target.value)} placeholder="code-reviewer" maxLength={120} autoFocus aria-label="Agent name" />
        </Field>
        <Field label="Provider">
          <Select value={provider} onChange={(v) => setProvider(v as Provider)} label="Provider" options={PROVIDERS.map((p) => ({ value: p, label: p }))} />
        </Field>
      </div>
      <div style={{ marginTop: 16 }}>
        <WriteButton type="submit" variant="primary" disabled={pending || !name.trim() || !org.data}>
          {pending ? "Adding…" : "Continue"}
        </WriteButton>
      </div>
      {error && (
        <p className="err" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
    </form>
  );
}

function ConnectBlock({ created }: { created: CreatedAgent }) {
  const lines = envLines(created);
  const text = lines
    .filter((l) => l.key)
    .map((l) => `${l.key}=${l.value}`)
    .join("\n");
  return (
    <>
      <p className="fog" style={{ margin: "2px 0 16px" }}>
        Add these to the agent&apos;s environment. Your provider key stays where it is.
      </p>
      <pre className="code">
        {lines.map((l, i) => (
          <span key={i}>
            {i > 0 && "\n"}
            {l.comment ? (
              <span className="c">{l.comment}</span>
            ) : (
              <>
                <span className="k2">{l.key}</span>={l.value}
              </>
            )}
          </span>
        ))}
      </pre>
      <div style={{ display: "flex", alignItems: "center", gap: 16, marginTop: 16 }}>
        <Copy text={text} variant="primary" />
        <span className="fog s13">The token is shown once.</span>
      </div>
    </>
  );
}

const IMPORT_SOURCES: { value: ImportSource; label: string }[] = [
  { value: "langfuse", label: "Langfuse" },
  { value: "langsmith", label: "LangSmith" },
  { value: "otel", label: "OpenTelemetry" },
  { value: "braintrust", label: "Braintrust" },
  { value: "phoenix", label: "Phoenix" },
  { value: "kitaru", label: "Kitaru" },
];

const IMPORT_EXAMPLE = '{\n  "id": "trace-123",\n  "model": "gpt-4o",\n  "messages": [{ "role": "user", "content": "…" }]\n}';

function ImportForm({ agentId }: { agentId: string }) {
  const toast = useToast();
  const [source, setSource] = useState<ImportSource>("langfuse");
  const [json, setJson] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ id: string; steps: number } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    let payload: unknown;
    try {
      payload = JSON.parse(json);
    } catch {
      setError("That isn't valid JSON. Paste one exported trace.");
      return;
    }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      setError("Paste one trace as a JSON object, not a list.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await importTrace(source, agentId, payload as Record<string, unknown>);
      setDone({ id: res.session_uuid, steps: res.step_count });
      setJson("");
      toast.show(`Imported ${plural(res.step_count, "step")}`);
      invalidate("sessions", "stack:", "fp:");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setPending(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ marginTop: 16, display: "grid", gap: 16 }}>
      <div style={{ width: 220 }}>
        <Field label="Source">
          <Select value={source} onChange={(v) => setSource(v as ImportSource)} label="Trace source" options={IMPORT_SOURCES} />
        </Field>
      </div>
      <Field label="Trace JSON" hint="One exported trace. Secrets and personal data are scrubbed before it is stored.">
        <textarea className="inp mono" rows={7} value={json} onChange={(e) => setJson(e.target.value)} placeholder={IMPORT_EXAMPLE} aria-label="Trace JSON" spellCheck={false} />
      </Field>
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <WriteButton type="submit" disabled={pending || !json.trim()}>
          {pending ? "Importing…" : "Import"}
        </WriteButton>
        {done && (
          <span className="fog s13">
            Imported {plural(done.steps, "step")}.{" "}
            <Link href={`/sessions/${done.id}`} style={{ color: "var(--paper)", textDecoration: "underline", textUnderlineOffset: 3 }}>
              Open session
            </Link>
          </span>
        )}
      </div>
      {error && (
        <p className="err" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </form>
  );
}

function WaitingStep({ created }: { created: CreatedAgent }) {
  const [importOpen, setImportOpen] = useState(false);
  const first = useQuery(`sessions:first:${created.id}`, () => listSessions(created.id, { pageSize: 1 }), { refreshMs: 3000 });
  const session = first.data?.items[0];

  return (
    <div className="step">
      <StepMark n={3} state={session ? "done" : "on"} />
      <div style={{ minWidth: 0 }}>
        <div className="stt" style={session ? undefined : { color: "var(--mist)" }}>
          {session ? "First session recorded" : "Waiting for first session"}
        </div>
        {session ? (
          <p className="fog" style={{ margin: "8px 0 0" }}>
            <Link href={`/sessions/${session.id}`} style={{ color: "var(--paper)", textDecoration: "underline", textUnderlineOffset: 4 }}>
              Open the session
            </Link>{" "}
            to see every step it recorded.
          </p>
        ) : (
          <p style={{ display: "flex", alignItems: "center", gap: 12, margin: "8px 0 0" }}>
            <i className="live" />
            <span className="fog">Listening on {hostOf(created.proxy_base_url)}. Run the agent once and it appears here.</span>
          </p>
        )}
        <p className="fog s13" style={{ marginTop: 24, marginBottom: 0 }}>
          Already tracing?{" "}
          <button
            type="button"
            aria-expanded={importOpen}
            onClick={() => setImportOpen(!importOpen)}
            style={{ color: "var(--paper)", textDecoration: "underline", textDecorationColor: "var(--rule)", textUnderlineOffset: 4 }}
          >
            Import from Langfuse, LangSmith, OTel, Braintrust or Phoenix
          </button>
        </p>
        {importOpen && <ImportForm agentId={created.id} />}
      </div>
    </div>
  );
}

export default function AddAgentPage() {
  const [created, setCreated] = useState<CreatedAgent | null>(null);

  const onCreated = (c: CreatedAgent) => {
    setCreated(c);
    // Mark the new row in the list without a navigation, which would remount this page and drop the token.
    window.history.replaceState(null, "", `/agents/new?id=${c.id}`);
  };

  return (
    <Detail>
      <DetailHeader
        crumb={
          <>
            <Link href="/agents">Agents</Link>
            <Icon name="right" size={14} />
            New
          </>
        }
        title="Add agent"
        meta="Point the agent's SDK at Meridian. Nothing else in your code changes."
      />
      <div className="steps" style={{ maxWidth: "var(--block)" }}>
        <div className="step">
          <StepMark n={1} state={created ? "done" : "on"} />
          <div>
            <div className="stt">Name &amp; provider</div>
            {created ? (
              <p className="fog" style={{ margin: "2px 0 0" }}>
                {created.name} · {created.default_provider}
              </p>
            ) : (
              <NameStep onCreated={onCreated} />
            )}
          </div>
        </div>
        <div className="step">
          <StepMark n={2} state={created ? "on" : "todo"} />
          {/* min-width 0 lets the env block scroll instead of widening the column */}
          <div style={{ minWidth: 0 }}>
            <div className="stt" style={created ? undefined : { color: "var(--fog)" }}>
              Connect
            </div>
            {created && <ConnectBlock created={created} />}
          </div>
        </div>
        {created ? (
          <WaitingStep created={created} />
        ) : (
          <div className="step">
            <StepMark n={3} state="todo" />
            <div className="stt" style={{ color: "var(--fog)" }}>
              Waiting for first session
            </div>
          </div>
        )}
      </div>
    </Detail>
  );
}
