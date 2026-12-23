/**
 * Typed client for the Meridian control-plane API (apps/api).
 *
 * Every call goes to the real API. There is no seeded or "preview" fallback: when the
 * API is down or returns an error, the caller gets an ApiError and the page shows it.
 */

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/+$/, "");
// Shown in agent setup snippets. Without NEXT_PUBLIC_PROXY_URL a production build points at the
// hosted proxy, never at localhost; `next dev` uses the local proxy from docker compose.
export const PROXY_BASE_URL = (
  process.env.NEXT_PUBLIC_PROXY_URL ||
  (process.env.NODE_ENV === "development" ? "http://localhost:8001" : "https://proxy.meridian.dev")
).replace(/\/+$/, "");

export type Role = "Engineer" | "Security Admin" | "Viewer";
export const ROLES: Role[] = ["Engineer", "Security Admin", "Viewer"];
const ROLE_KEY = "meridian_rbac_role";

export function getRole(): Role {
  if (typeof window === "undefined") return "Engineer";
  const stored = window.localStorage.getItem(ROLE_KEY);
  return stored === "Security Admin" || stored === "Viewer" ? stored : "Engineer";
}

export function setRole(role: Role): void {
  window.localStorage.setItem(ROLE_KEY, role);
}

export class ApiError extends Error {
  status: number;
  detail: string;
  /** Machine-readable error code from a structured detail ({"error": "daily_spend_cap_exceeded", …}). */
  code: string | null;
  constructor(status: number, detail: string, code: string | null = null) {
    super(status === 0 ? detail : `${detail} (HTTP ${status})`);
    this.status = status;
    this.detail = detail;
    this.code = code;
  }
}

function errorCode(raw: string): string | null {
  try {
    const d = (JSON.parse(raw) as { detail?: unknown })?.detail;
    if (d && typeof d === "object" && !Array.isArray(d) && "error" in d) return String((d as { error: unknown }).error);
  } catch {
    // not JSON
  }
  return null;
}

function describeDetail(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { detail?: unknown };
    const d = parsed?.detail;
    if (typeof d === "string") return d;
    if (d && typeof d === "object" && "error" in d) {
      const o = d as { error?: string; message?: string; role?: string; required_roles?: string[] };
      if (o.error === "insufficient_role") {
        return `Your role (${o.role}) can't do this. It needs ${(o.required_roles || []).join(" or ")}.`;
      }
      if (o.error === "agent_limit_reached") {
        return `Your plan's agent limit is reached. ${o.message || ""}`.trim();
      }
      return o.message || String(o.error).replace(/_/g, " ");
    }
    if (Array.isArray(d)) {
      return d
        .map((e: { msg?: string; loc?: unknown[] }) => `${(e.loc || []).slice(1).join(".")}: ${e.msg}`)
        .join("; ");
    }
  } catch {
    // not JSON
  }
  return raw.slice(0, 300) || "Request failed";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const role = getRole();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "X-Meridian-Role": role,
        "X-Meridian-Actor": `${role.toLowerCase().replace(/\s+/g, "-")}@meridian.local`,
        ...(init?.headers || {}),
      },
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, `Can't reach the Meridian API at ${API_BASE_URL}`);
  }
  if (!res.ok) {
    const raw = await res.text();
    throw new ApiError(res.status, describeDetail(raw), errorCode(raw));
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const post = <T>(path: string, body?: unknown) =>
  api<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
const patch = <T>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body: JSON.stringify(body) });

/* ---------------- types ---------------- */

export type Provider = "openai" | "anthropic" | "gemini" | "bedrock" | "vertex" | "openrouter";
export const PROVIDERS: Provider[] = ["anthropic", "openai", "gemini", "bedrock", "vertex", "openrouter"];

export interface Health {
  status: string;
  service: string;
  database: string;
}

export interface Org {
  org_id: string;
  name: string;
  plan: "free" | "pro" | "enterprise";
  retention_days: number;
  max_agents: number;
  monthly_replay_limit: number;
}

export interface Agent {
  id: string;
  org_id: string;
  name: string;
  default_provider: Provider;
  circuit_breaker_enabled: boolean;
  circuit_breaker_state: "CLOSED" | "TRIPPED" | string;
  canary_rollout_pct: number;
  max_daily_canary_spend_usd: number;
  fallback_route: string | null;
  created_at: string | null;
}

export interface CreatedAgent {
  id: string;
  org_id: string;
  name: string;
  default_provider: Provider;
  ingestion_token: string;
  proxy_base_url: string;
}

export interface StackSnapshot {
  model_id?: string;
  provider?: string;
  region?: string;
  api_version?: string;
  temperature?: number | null;
  reasoning_effort?: string | null;
  system_prompt_hash?: string | null;
  tool_schema_hash?: string | null;
  system_fingerprint?: string | null;
  sdk_harness_version?: string | null;
}

export interface SessionSummary {
  id: string;
  agent_id: string;
  external_session_id: string | null;
  stack_snapshot: StackSnapshot;
  is_golden: boolean;
  created_at: string | null;
  expires_at: string;
  title: string | null;
  step_count: number;
  duration_ms: number;
  cost_usd: number;
}

export interface SessionPage {
  items: SessionSummary[];
  total: number;
  page: number;
  page_size: number;
  has_next: boolean;
}

export interface ToolCall {
  id?: string;
  name: string;
  arguments?: unknown;
  is_mutating?: boolean;
}

export interface Step {
  step_index: number;
  role: "user" | "assistant" | "tool" | "system";
  content?: string | null;
  thinking_tokens?: number | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  tool_calls?: ToolCall[];
  tool_call_id?: string | null;
  name?: string | null;
  output?: unknown;
  latency_ms?: number | null;
  cost_usd?: number | null;
}

export interface SessionDetail {
  id: string;
  agent_id: string;
  external_session_id: string | null;
  stack_snapshot: StackSnapshot;
  cassette: { schema_version?: string; steps?: Step[] } & Record<string, unknown>;
  is_golden: boolean;
  created_at: string | null;
  expires_at: string;
}

export const AXES = [
  "file_reads_per_edit",
  "thinking_length",
  "checks_before_write_actions",
  "cost_per_task",
  "steps_per_task",
  "tests_run_before_done",
  "latency",
  "refusal_rate",
] as const;
export type Axis = (typeof AXES)[number];
export type Radar = Record<Axis, number>;

export const AXIS_LABEL: Record<Axis, string> = {
  file_reads_per_edit: "File reads per edit",
  thinking_length: "Thinking tokens",
  checks_before_write_actions: "Checks before write",
  cost_per_task: "Cost per session",
  steps_per_task: "Steps per session",
  tests_run_before_done: "Tests run",
  latency: "Latency",
  refusal_rate: "Refusal rate",
};

export interface Fingerprint {
  agent_id: string;
  sample_count: number;
  golden_set_count: number;
  radar_8_axis: Radar;
  baseline_radar_8_axis: Radar;
  rule_violations: { total_violations: number; by_rule: Record<string, number>; recent_session_ids: string[] };
}

export interface Rule {
  id: string;
  agent_id: string;
  name: string;
  rule_spec: { type?: string; first?: string; second?: string; tool?: string; domain?: string } & Record<string, unknown>;
  source: "manual" | "auto_mined";
  status: "suggested" | "active" | "disabled";
  created_at: string | null;
}

/** One alert channel's delivery, from POST /v1/agents/{id}/alarms/{alarm_id}/dispatch. */
export interface Delivery {
  channel_id: string;
  channel_type: string;
  status_code: number | null;
  delivered: boolean;
  error?: string;
}

export interface DispatchResult {
  alarm_id: string;
  dispatched_count: number;
  deliveries: Delivery[];
}

export interface Alarm {
  id: string;
  agent_id: string;
  severity: "info" | "warning" | "critical" | string;
  confidence_pct: number;
  p_value: number;
  e_value: number;
  radar_diff: Partial<Radar> & {
    summary?: string;
    drifted_axes?: string[];
    deltas?: Record<string, number>;
    noise_floor?: number;
    observed_shift?: number;
    baseline_sessions?: number;
    current_sessions?: number;
  } & Record<string, unknown>;
  bisect_attribution: Record<string, number> | null;
  evidence_pack: { plain_english_report?: string; sample_cassette_ids?: string[] } & Record<string, unknown>;
  status: "open" | "acknowledged" | "resolved";
  started_at: string;
}

export interface Deprecation {
  model_id: string;
  provider: string;
  retirement_date: string;
  recommended_replacement: string;
  affected_sessions: number;
  severity: "warning" | "critical";
}

export interface CanaryRun {
  status: string;
  agent_id: string;
  estimated_cost_usd: number;
  remaining_daily_budget_usd: number;
}

export type ChannelType = "slack" | "pagerduty" | "linear" | "jira" | "email" | "webhook";
export const CHANNEL_TYPES: ChannelType[] = ["slack", "pagerduty", "linear", "jira", "email", "webhook"];
export interface AlertChannel {
  id: string;
  agent_id: string;
  channel_type: ChannelType;
  target_url: string;
  enabled: boolean;
  has_signing_secret: boolean;
}

export type ReplayMode = "step_locked" | "free_run" | "what_if_grid" | "attack_splice";
export interface TrajectoryItem {
  step_index: number;
  baseline_tool: string | null;
  candidate_tool: string | null;
  status: "matched" | "similar" | "diverged";
  fidelity_rung: number;
  detail: string;
}
export interface Replay {
  id: string;
  agent_id: string;
  mode: ReplayMode;
  candidate_config: { model_id?: string; provider?: string; reasoning_effort?: string; temperature?: number; system_prompt_override?: string } & Record<string, unknown>;
  repeat_n: number;
  pass_k_rate: number | null;
  avg_fidelity_score: number | null;
  cost_delta_usd: number | null;
  latency_delta_ms: number | null;
  first_divergence_step: number | null;
  trajectory_diff: TrajectoryItem[];
  status: string;
  created_at: string | null;
}

export interface Bisect {
  job_id: string;
  agent_id: string;
  primary_cause: string;
  dimensions: { dimension: "effort" | "model" | "prompt" | "tools"; blame_score: number; changed: boolean; detail: string }[];
  status: string;
}

export interface BreakerResult {
  agent_id: string;
  fallback_warning: string | null;
  circuit_breaker_enabled: boolean;
  circuit_breaker_state: string;
  fallback_route: string | null;
  canary_rollout_pct: number;
}

export interface Certificate {
  agent_id: string;
  source_model: string;
  target_model: string;
  verdict: "GO" | "NO-GO";
  pass_k_rate: number;
  hijack_delta: number;
  cost_delta_pct: number;
  latency_delta_ms: number;
  approved_by: string;
  issued_at?: string;
}

export interface ProviderKey {
  provider: Provider;
  configured: boolean;
}

export interface AuditEntry {
  id: string;
  org_id: string;
  actor_id: string;
  action: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface Weather {
  generated_at: string;
  systemic_banner: { active: boolean; severity: string; headline: string; affected_pct: number; detected_at_utc: string };
  models: {
    family: string;
    model_id: string;
    provider: string;
    stability_index: number;
    status: string;
    tool_call_rate: number;
    thinking_tokens_avg: number;
    refusal_rate: number;
    file_reads_per_edit: number;
    shift_note: string | null;
  }[];
  timeline_24h: { hour: string; claude: number; gpt: number; gemini: number }[];
}

export type ImportSource = "langfuse" | "langsmith" | "braintrust" | "phoenix" | "kitaru" | "otel";

export interface SsoMetadata {
  saml_entity_id: string;
  acs_url: string;
  oidc_redirect_uri: string;
  supported_roles: string[];
}

/* ---------------- endpoints ---------------- */

export const getHealth = () => api<Health>("/health");

// orgs, plan, audit, billing
export const listOrgs = () => api<Org[]>("/v1/orgs");
export const getEntitlements = (orgId: string) => api<Org>(`/v1/orgs/${orgId}/entitlements`);
export const listAuditLogs = (orgId: string) => api<AuditEntry[]>(`/v1/orgs/${orgId}/audit-logs`);
export const createCheckout = (orgId: string) =>
  post<{ checkout_url: string }>("/v1/billing/checkout", {
    org_id: orgId,
    plan: "pro",
    success_url: `${window.location.origin}/settings/plan?checkout=done`,
    cancel_url: `${window.location.origin}/settings/plan`,
  });
export const createPortal = (orgId: string) =>
  post<{ portal_url: string }>("/v1/billing/portal", { org_id: orgId, return_url: `${window.location.origin}/settings/plan` });
export const getSsoMetadata = () => api<SsoMetadata>("/v1/auth/sso/metadata");

// agents + keys
export const listAgents = (orgId?: string) => api<Agent[]>(`/v1/agents${orgId ? `?org_id=${orgId}` : ""}`);
export const getAgent = (agentId: string) => api<Agent>(`/v1/agents/${agentId}`);
export const createAgent = (body: { org_id: string; name: string; default_provider: Provider; proxy_base_host: string }) =>
  post<CreatedAgent>("/v1/agents", body);
export const listKeys = (agentId: string) => api<ProviderKey[]>(`/v1/agents/${agentId}/keys`);
export const upsertKey = (agentId: string, provider: Provider, apiKey: string) =>
  post<ProviderKey>(`/v1/agents/${agentId}/keys`, { provider, api_key: apiKey });

// sessions
export function listSessions(
  agentId: string,
  opts: { page?: number; pageSize?: number; golden?: boolean; sinceHours?: number } = {},
) {
  const q = new URLSearchParams({ page: String(opts.page ?? 1), page_size: String(opts.pageSize ?? 50) });
  if (opts.golden) q.set("is_golden", "true");
  if (opts.sinceHours) q.set("since_hours", String(opts.sinceHours));
  return api<SessionPage>(`/v1/agents/${agentId}/sessions?${q}`);
}
export const getSession = (sessionId: string) => api<SessionDetail>(`/v1/sessions/${sessionId}`);
export const importTrace = (source: ImportSource, agentId: string, payload: Record<string, unknown>) =>
  post<{ session_uuid: string; external_session_id: string; source: string; step_count: number }>(`/v1/imports/${source}`, {
    agent_id: agentId,
    payload,
  });

// behaviour
export const getFingerprint = (agentId: string) => api<Fingerprint>(`/v1/agents/${agentId}/fingerprint`);
export const listRules = (agentId: string) => api<Rule[]>(`/v1/agents/${agentId}/rules`);
export const createRule = (agentId: string, name: string, first: string, second: string) =>
  post<Rule>(`/v1/agents/${agentId}/rules`, { name, rule_spec: { type: "precedes", first, second } });
export const setRuleStatus = (agentId: string, ruleId: string, status: Rule["status"]) =>
  patch<Rule>(`/v1/agents/${agentId}/rules/${ruleId}`, { status });

// alarms + monitors
export const listAlarms = (agentId: string) => api<Alarm[]>(`/v1/agents/${agentId}/alarms`);
export const setAlarmStatus = (agentId: string, alarmId: string, status: Alarm["status"]) =>
  patch<Alarm>(`/v1/agents/${agentId}/alarms/${alarmId}`, { status });
export const dispatchAlarm = (agentId: string, alarmId: string) =>
  post<DispatchResult>(`/v1/agents/${agentId}/alarms/${alarmId}/dispatch`);
export const getEvidencePack = (alarmId: string) => api<Record<string, unknown>>(`/v1/alarms/${alarmId}/evidence-pack`);
export const listDeprecations = (agentId: string) => api<Deprecation[]>(`/v1/agents/${agentId}/deprecations`);
export const runCanary = (agentId: string, estimatedCostUsd = 0.05) =>
  post<CanaryRun>(`/v1/agents/${agentId}/canary/run`, { estimated_cost_usd: estimatedCostUsd });
export const listChannels = (agentId: string) => api<AlertChannel[]>(`/v1/agents/${agentId}/alerts/channels`);
export const createChannel = (
  agentId: string,
  body: { channel_type: ChannelType; target_url: string; routing_key?: string; signing_secret?: string },
) => post<AlertChannel>(`/v1/agents/${agentId}/alerts/channels`, body);

// replay + root cause
export const listReplays = (agentId: string) => api<Replay[]>(`/v1/agents/${agentId}/replays`);
export const getReplay = (replayId: string) => api<Replay>(`/v1/replays/${replayId}`);
export const createReplay = (
  agentId: string,
  body: { mode: ReplayMode; candidate_config: Record<string, unknown>; repeat_n: number; cassette_ids?: string[]; estimated_cost_usd?: number },
) => post<Replay>(`/v1/agents/${agentId}/replays`, body);
export const runBisect = (agentId: string, alarmId: string) => post<Bisect>(`/v1/agents/${agentId}/bisect`, { alarm_id: alarmId });

// protect
export const updateBreaker = (
  agentId: string,
  body: { circuit_breaker_enabled?: boolean; circuit_breaker_state?: "CLOSED" | "TRIPPED"; fallback_route?: string; canary_rollout_pct?: number },
) => post<BreakerResult>(`/v1/agents/${agentId}/circuit-breaker`, body);
export const getCertificate = (agentId: string) => api<Certificate>(`/v1/agents/${agentId}/migration-certificate`);
export const issueCertificate = (
  agentId: string,
  body: { source_model: string; target_model: string; pass_k_rate: number; hijack_delta: number; cost_delta_pct: number; latency_delta_ms: number },
) => post<Certificate>(`/v1/agents/${agentId}/migration-certificate`, body);

// public
export const getWeather = () => api<Weather>("/v1/public/weather");
