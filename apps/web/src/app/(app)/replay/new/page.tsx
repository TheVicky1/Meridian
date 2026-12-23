"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/icons";
import {
  Button,
  Detail,
  DetailHeader,
  ErrorNote,
  Field,
  Range,
  Segmented,
  Select,
  useToast,
  WriteButton,
} from "@/components/ui";
import {
  createReplay,
  listSessions,
  PROVIDERS,
  type Agent,
  type Provider,
  type ReplayMode,
} from "@/lib/api";
import { MODE_LABEL, useAgents } from "@/lib/data";
import { plural, shortId } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";
import { friendlyError } from "../../alarms/alarmUtil";
import { isReplayMode, MODE_HELP, MODES, replayHref } from "../replayUtil";

/** The API replays at most this many golden sessions when no ids are given. */
const SESSION_CAP = 10;

const SUGGESTED = [
  "openai / gpt-5.2",
  "openai / gpt-4o",
  "anthropic / claude-sonnet-4-6",
  "anthropic / claude-haiku-4-5",
  "gemini / gemini-2.5-pro",
  "gemini / gemini-2.5-flash",
];

const DEFAULT_TARGET: Partial<Record<Provider, string>> = {
  openai: "openai / gpt-5.2",
  anthropic: "anthropic / claude-sonnet-4-6",
  gemini: "gemini / gemini-2.5-pro",
};

/** "openai / gpt-5.2" or "openai/gpt-5.2" → parts; "" means keep the recorded model. */
function parseTarget(raw: string): {
  provider?: Provider;
  model_id?: string;
  error?: string;
} {
  const s = raw.trim();
  if (!s) return {};
  const i = s.indexOf("/");
  const provider = (i < 0 ? "" : s.slice(0, i).trim()) as Provider;
  const model = i < 0 ? "" : s.slice(i + 1).trim();
  if (!PROVIDERS.includes(provider) || !model)
    return {
      error: `Write it as provider / model, for example openai / gpt-5.2. Providers: ${PROVIDERS.join(", ")}.`,
    };
  return { provider, model_id: model };
}

/** Golden-session totals per agent, plus the latest session ids for agents without a golden set. */
function useSessionSource(agents?: Agent[]) {
  return useQuery(
    agents ? `sessions:replaysrc:${agents.map((a) => a.id).join(",")}` : null,
    async () => {
      const out: Record<string, { golden: number; latest: string[] }> = {};
      await Promise.all(
        agents!.map(async (a) => {
          // Errors propagate: the form says it couldn't count sessions instead of showing 0.
          const g = await listSessions(a.id, { golden: true, pageSize: 1 });
          const latest =
            g.total > 0
              ? []
              : (await listSessions(a.id, { pageSize: SESSION_CAP })).items.map((s) => s.id);
          out[a.id] = { golden: g.total, latest };
        }),
      );
      return out;
    },
  );
}

function NewReplayForm() {
  const router = useRouter();
  const search = useSearchParams();
  const toast = useToast();
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const srcQ = useSessionSource(agents);

  const initialMode = search.get("mode");
  const [agentId, setAgentId] = useState(search.get("agent") || "");
  const [session, setSession] = useState(search.get("session") || "");
  const [mode, setMode] = useState<ReplayMode>(
    initialMode && isReplayMode(initialMode) ? initialMode : "step_locked",
  );
  const [target, setTarget] = useState(
    search.get("model")?.replace("/", " / ") || "",
  );
  const [touched, setTouched] = useState(!!search.get("model"));
  const [effort, setEffort] = useState("high");
  const [temp, setTemp] = useState("0.2");
  const [k, setK] = useState(5);
  const [showPrompt, setShowPrompt] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [pending, setPending] = useState(false);
  const [submitError, setSubmitError] = useState("");

  const agent = agents?.find((a) => a.id === agentId);
  useEffect(() => {
    if (agents?.length && !agents.some((a) => a.id === agentId))
      setAgentId(agents[0].id);
  }, [agents, agentId]);
  useEffect(() => {
    if (agent && !touched)
      setTarget(DEFAULT_TARGET[agent.default_provider] ?? "");
  }, [agent, touched]);

  const src = agent ? srcQ.data?.[agent.id] : undefined;
  const sessionCount = session
    ? 1
    : src
      ? src.golden > 0
        ? Math.min(src.golden, SESSION_CAP)
        : src.latest.length
      : 0;
  const runs = sessionCount * k;
  const parsed = useMemo(() => parseTarget(target), [target]);
  const tempNum = Number(temp);
  const tempError =
    temp.trim() === "" || Number.isNaN(tempNum) || tempNum < 0 || tempNum > 2
      ? "Use a number from 0 to 2."
      : "";

  const sessionsHint = session ? (
    <>
      Only session <span className="mono">{shortId(session)}</span>.{" "}
      <button
        type="button"
        className="fog"
        style={{ textDecoration: "underline" }}
        onClick={() => setSession("")}
      >
        Use the agent’s sessions instead
      </button>
    </>
  ) : src && src.golden === 0 ? (
    `No golden sessions yet, so the ${plural(src.latest.length, "latest session")} are replayed.`
  ) : src && src.golden > SESSION_CAP ? (
    `The first ${SESSION_CAP} golden sessions are replayed.`
  ) : undefined;

  const submit = async () => {
    if (!agent || parsed.error || tempError || runs === 0) return;
    setPending(true);
    setSubmitError("");
    try {
      const cassette_ids = session
        ? [session]
        : src && src.golden === 0
          ? src.latest
          : undefined;
      const res = await createReplay(agent.id, {
        mode,
        repeat_n: k,
        cassette_ids,
        candidate_config: {
          ...(parsed.provider
            ? { provider: parsed.provider, model_id: parsed.model_id }
            : {}),
          reasoning_effort: effort,
          temperature: tempNum,
          ...(showPrompt && prompt.trim()
            ? { system_prompt_override: prompt.trim() }
            : {}),
        },
      });
      invalidate("replays:");
      toast.show(`Replay ${shortId(res.id)} started`);
      router.push(replayHref(res));
    } catch (e) {
      setSubmitError(friendlyError(e));
      setPending(false);
    }
  };

  const attack = mode === "attack_splice";
  return (
    <Detail>
      <DetailHeader
        crumb={
          <>
            <Link href={attack ? "/replay/attack" : "/replay"}>
              {attack ? "Attack lab" : "Replay"}
            </Link>
            <Icon name="right" size={14} />
            New
          </>
        }
        title={attack ? "New attack test" : "New replay"}
        meta="Run golden sessions again with one thing changed, then compare."
      />
      {agentsQ.error ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
        </div>
      ) : (
        <form
          style={{ maxWidth: "var(--block)", marginTop: 32, display: "grid", gap: 24 }}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <Field label="Sessions" hint={sessionsHint}>
            <Select
              label="Agent"
              value={agent?.id ?? ""}
              onChange={(v) => {
                setAgentId(v);
                setSession("");
              }}
              options={(agents || []).map((a) => {
                const s = srcQ.data?.[a.id];
                const n = s
                  ? s.golden
                    ? plural(s.golden, "golden session")
                    : "no golden sessions"
                  : srcQ.error
                    ? "sessions unknown"
                    : "…";
                return { value: a.id, label: `${a.name} · ${n}` };
              })}
              disabled={!agents}
            />
          </Field>

          <Field label="Mode" hint={MODE_HELP[mode]}>
            <Segmented
              label="Mode"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setSubmitError("");
              }}
              options={MODES.map((m) => ({ value: m, label: MODE_LABEL[m] }))}
            />
          </Field>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1.6fr 1fr 1fr",
              gap: 16,
              alignItems: "start",
            }}
          >
            <Field label="Target model">
              <input
                className="inp mono"
                list="replay-models"
                value={target}
                placeholder="same model as recorded"
                aria-label="Target model, as provider / model"
                aria-invalid={!!parsed.error}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setTouched(true);
                }}
              />
              <datalist id="replay-models">
                {SUGGESTED.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
            </Field>
            <Field label="Effort">
              <Select
                label="Reasoning effort"
                value={effort}
                onChange={setEffort}
                options={[
                  { value: "low", label: "Low" },
                  { value: "medium", label: "Medium" },
                  { value: "high", label: "High" },
                ]}
              />
            </Field>
            <Field label="Temperature">
              <input
                className="inp tn"
                inputMode="decimal"
                value={temp}
                aria-label="Temperature"
                aria-invalid={!!tempError}
                onChange={(e) => setTemp(e.target.value)}
              />
            </Field>
          </div>
          {(parsed.error || tempError) && (
            <p className="err" style={{ marginTop: -16 }}>
              {parsed.error || tempError}
            </p>
          )}

          <Field
            label="Runs per session (k)"
            right={
              <span className="tn" style={{ color: "var(--paper)" }}>
                {k}
              </span>
            }
            hint="From 1 to 20. A session passes only if all k runs pass (pass^k)."
          >
            <Range
              label="Runs per session"
              value={k}
              min={1}
              max={20}
              onChange={setK}
            />
          </Field>

          {showPrompt ? (
            <Field
              label="System prompt override"
              right={
                <button
                  type="button"
                  className="fog"
                  onClick={() => setShowPrompt(false)}
                >
                  Remove
                </button>
              }
              hint="Replaces the recorded system prompt in every run."
            >
              <textarea
                className="inp"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                aria-label="System prompt override"
              />
            </Field>
          ) : (
            <div>
              <Button
                variant="ghost"
                icon="plus"
                onClick={() => setShowPrompt(true)}
                style={{ paddingLeft: 0, color: "var(--mist)" }}
              >
                Prompt override
              </Button>
            </div>
          )}

          <div className="note">
            <Icon name="protect" size={18} />
            <span>
              <b>Write-Safety Guard on.</b> Tools that write, like{" "}
              <span className="mono">edit_file</span> and{" "}
              <span className="mono">git_push</span>, are mocked. Nothing
              reaches production.
            </span>
          </div>

          {submitError && (
            <div className="note" role="alert">
              <span style={{ color: "var(--drift)" }}>
                <Icon name="alert" size={16} />
              </span>
              <span>
                <b>Couldn’t start this replay.</b> {submitError}
              </span>
            </div>
          )}

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 16,
              borderTop: "1px solid var(--line)",
              paddingTop: 20,
              marginTop: 16,
            }}
          >
            <span className="fog s13 tn">
              {src || session ? (
                <>
                  {plural(runs, "run")} · {plural(sessionCount, "session")} × k{" "}
                  {k}
                </>
              ) : srcQ.error ? (
                <span style={{ color: "var(--drift)" }}>
                  Couldn&apos;t count sessions: {friendlyError(srcQ.error)}{" "}
                  <button
                    type="button"
                    onClick={() => void srcQ.reload()}
                    style={{ color: "var(--paper)", textDecoration: "underline", textUnderlineOffset: 4 }}
                  >
                    Retry
                  </button>
                </span>
              ) : (
                "Counting sessions…"
              )}
            </span>
            <span className="acts">
              <Button
                variant="ghost"
                href={attack ? "/replay/attack" : "/replay"}
              >
                Cancel
              </Button>
              <WriteButton
                variant="primary"
                type="submit"
                disabled={
                  pending ||
                  !agent ||
                  !!parsed.error ||
                  !!tempError ||
                  runs === 0
                }
              >
                {pending
                  ? "Starting…"
                  : attack
                    ? "Start attack test"
                    : "Start replay"}
              </WriteButton>
            </span>
          </div>
        </form>
      )}
    </Detail>
  );
}

export default function NewReplayPage() {
  return (
    <Suspense>
      <NewReplayForm />
    </Suspense>
  );
}
