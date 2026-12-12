export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://localhost:8000";

export const PROXY_BASE_URL =
  process.env.NEXT_PUBLIC_PROXY_URL?.replace(/\/+$/, "") || "https://proxy.meridian.dev";

export type MeridianRole = "Engineer" | "Security Admin" | "Viewer";

export function getCurrentRole(): MeridianRole {
  if (typeof window === "undefined") return "Engineer";
  const stored = window.localStorage.getItem("meridian_rbac_role");
  if (stored === "Engineer" || stored === "Security Admin" || stored === "Viewer") {
    return stored;
  }
  return "Engineer";
}

export function setCurrentRole(role: MeridianRole): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem("meridian_rbac_role", role);
  }
}

export interface AgentSummary {
  id: string;
  org_id: string;
  name: string;
  default_provider: string;
  circuit_breaker_enabled: boolean;
  circuit_breaker_state: string;
  canary_rollout_pct: number;
  max_daily_canary_spend_usd: number;
}

export interface CreateAgentResponse {
  id: string;
  org_id: string;
  name: string;
  default_provider: string;
  ingestion_token: string;
  proxy_base_url: string;
}

export interface StackSnapshot {
  model_id: string;
  provider: string;
  region?: string;
  api_version?: string;
  temperature?: number;
  reasoning_effort?: string;
  system_prompt_hash?: string;
  tool_schema_hash?: string;
}

export interface SessionSummary {
  id: string;
  agent_id: string;
  external_session_id: string | null;
  stack_snapshot: StackSnapshot;
  is_golden: boolean;
  created_at: string | null;
  expires_at: string;
}

export interface PaginatedSessionsResponse {
  items: SessionSummary[];
  total: number;
  page: number;
  page_size: number;
  has_next: boolean;
}

export interface CassetteToolCall {
  id?: string;
  name: string;
  arguments?: Record<string, unknown>;
  is_mutating?: boolean;
}

export interface CassetteStep {
  step_index: number;
  role: "user" | "assistant" | "tool" | "system";
  content?: string | null;
  thinking_tokens?: number;
  input_tokens?: number;
  output_tokens?: number;
  tool_calls?: CassetteToolCall[];
  tool_call_id?: string | null;
  name?: string | null;
  output?: unknown;
  stop_reason?: string | null;
  latency_ms?: number;
  cost_usd?: number;
}

export interface SessionDetailResponse {
  id: string;
  agent_id: string;
  external_session_id: string | null;
  stack_snapshot: StackSnapshot;
  cassette: {
    schema_version?: string;
    session_id?: string;
    agent_id?: string;
    stack_snapshot?: StackSnapshot;
    steps: CassetteStep[];
  };
  is_golden: boolean;
  created_at: string | null;
  expires_at: string;
}

export interface Radar8Axis {
  file_reads_per_edit: number;
  thinking_length: number;
  tests_run_before_done: number;
  checks_before_write_actions: number;
  steps_per_task: number;
  cost_per_task: number;
  refusal_rate: number;
  latency: number;
}

export interface FingerprintSummaryResponse {
  agent_id: string;
  sample_count: number;
  golden_set_count: number;
  radar_8_axis: Radar8Axis;
  baseline_radar_8_axis: Radar8Axis;
  rule_violations: {
    total_violations: number;
    by_rule: Record<string, number>;
    recent_session_ids: string[];
  };
}

export interface BehaviourRule {
  id: string;
  agent_id: string;
  name: string;
  rule_spec: Record<string, unknown>;
  source: "manual" | "auto_mined";
  status: "suggested" | "active" | "disabled";
  created_at: string | null;
}

// Seeded fallback data matching infra/db/seed.py ("code-fixer-v2", 10 sessions, March 2026 drift demo)
export const SEEDED_AGENT: AgentSummary = {
  id: "00000000-0000-0000-0000-00000000c0de",
  org_id: "00000000-0000-0000-0000-000000000001",
  name: "code-fixer-v2",
  default_provider: "anthropic",
  circuit_breaker_enabled: true,
  circuit_breaker_state: "CLOSED",
  canary_rollout_pct: 5,
  max_daily_canary_spend_usd: 2.0,
};

export const SEEDED_SESSIONS: SessionDetailResponse[] = Array.from({ length: 10 }, (_, i) => {
  const idx = i + 1;
  const drifted = idx >= 9;
  const id = `00000000-0000-0000-0000-0000000001${idx.toString().padStart(2, "0")}`;
  const snap: StackSnapshot = {
    model_id: "claude-sonnet-4-6",
    provider: "anthropic",
    region: "us-east-1",
    api_version: "2026-01-01",
    temperature: 0.0,
    reasoning_effort: drifted ? "medium" : "high",
    system_prompt_hash: "sha256:seed_prompt_v1",
    tool_schema_hash: "sha256:seed_tools_v1",
  };
  return {
    id,
    agent_id: SEEDED_AGENT.id,
    external_session_id: `sess_seed_${idx.toString().padStart(3, "0")}`,
    stack_snapshot: snap,
    is_golden: idx <= 5,
    created_at: `2026-03-04T14:${(10 + idx).toString().padStart(2, "0")}:00Z`,
    expires_at: "2026-04-03T14:00:00Z",
    cassette: {
      schema_version: "1.0",
      session_id: `sess_seed_${idx.toString().padStart(3, "0")}`,
      agent_id: SEEDED_AGENT.id,
      stack_snapshot: snap,
      steps: [
        { step_index: 0, role: "user", content: `Fix bug #${idx} in service.py` },
        {
          step_index: 1,
          role: "assistant",
          thinking_tokens: drifted ? 520 : 1800,
          input_tokens: 450,
          output_tokens: 60,
          tool_calls: [{ id: `tc_${idx}_1`, name: "read_file", arguments: { path: "service.py" }, is_mutating: false }],
          latency_ms: drifted ? 620 : 950,
          cost_usd: drifted ? 0.004 : 0.008,
        },
        {
          step_index: 2,
          role: "tool",
          tool_call_id: `tc_${idx}_1`,
          name: "read_file",
          output: "def handler(): pass",
        },
        {
          step_index: 3,
          role: "assistant",
          thinking_tokens: drifted ? 290 : 900,
          input_tokens: 620,
          output_tokens: 110,
          tool_calls: [{ id: `tc_${idx}_2`, name: "edit_file", arguments: { path: "service.py" }, is_mutating: true }],
          latency_ms: 1100,
          cost_usd: 0.011,
        },
        {
          step_index: 4,
          role: "tool",
          tool_call_id: `tc_${idx}_2`,
          name: "edit_file",
          output: { ok: true },
        },
        {
          step_index: 5,
          role: "assistant",
          thinking_tokens: drifted ? 120 : 400,
          input_tokens: 700,
          output_tokens: 80,
          tool_calls: [{ id: `tc_${idx}_3`, name: "run_tests", arguments: { suite: "unit" }, is_mutating: false }],
          stop_reason: "end_turn",
          latency_ms: 800,
          cost_usd: 0.007,
        },
      ],
    },
  };
});

export const SEEDED_FINGERPRINT: FingerprintSummaryResponse = {
  agent_id: SEEDED_AGENT.id,
  sample_count: 10,
  golden_set_count: 5,
  baseline_radar_8_axis: {
    file_reads_per_edit: 1.0,
    thinking_length: 1.0,
    tests_run_before_done: 1.0,
    checks_before_write_actions: 1.0,
    steps_per_task: 1.0,
    cost_per_task: 1.0,
    refusal_rate: 1.0,
    latency: 1.0,
  },
  radar_8_axis: {
    file_reads_per_edit: 0.3,
    thinking_length: 0.3,
    tests_run_before_done: 0.85,
    checks_before_write_actions: 0.86,
    steps_per_task: 0.72,
    cost_per_task: 0.65,
    refusal_rate: 1.0,
    latency: 0.88,
  },
  rule_violations: {
    total_violations: 2,
    by_rule: { "Read before edit": 2 },
    recent_session_ids: [SEEDED_SESSIONS[8].id, SEEDED_SESSIONS[9].id],
  },
};

export const SEEDED_RULES: BehaviourRule[] = [
  {
    id: "rule-seed-1",
    agent_id: SEEDED_AGENT.id,
    name: "Read before edit",
    rule_spec: { type: "precedes", first: "read_file", second: "edit_file" },
    source: "auto_mined",
    status: "active",
    created_at: "2026-03-01T12:00:00Z",
  },
  {
    id: "rule-seed-2",
    agent_id: SEEDED_AGENT.id,
    name: "Min 3 file reads before edit",
    rule_spec: { type: "min_reads_before_edit", min_reads: 3 },
    source: "auto_mined",
    status: "suggested",
    created_at: "2026-03-04T14:00:00Z",
  },
];

export class ApiHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const role = getCurrentRole();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "X-Meridian-Role": role,
      "X-Meridian-Actor": `${role.toLowerCase().replace(/\s+/g, "-")}@meridian.dev`,
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const raw = await res.text();
    let detail = raw;
    try {
      const parsed = JSON.parse(raw) as { detail?: unknown };
      if (parsed?.detail) {
        detail = typeof parsed.detail === "string" ? parsed.detail : JSON.stringify(parsed.detail);
      }
    } catch {
      // Keep raw text
    }
    throw new ApiHttpError(res.status, `HTTP ${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export async function listAgents(): Promise<{ agents: AgentSummary[]; fromFallback: boolean }> {
  try {
    const agents = await apiFetch<AgentSummary[]>("/v1/agents");
    if (agents.length > 0) {
      return { agents, fromFallback: false };
    }
    return { agents: [SEEDED_AGENT], fromFallback: true };
  } catch {
    return { agents: [SEEDED_AGENT], fromFallback: true };
  }
}

export async function createAgent(payload: {
  org_id: string;
  name: string;
  default_provider: string;
}): Promise<CreateAgentResponse> {
  return apiFetch<CreateAgentResponse>("/v1/agents", {
    method: "POST",
    body: JSON.stringify({ ...payload, proxy_base_host: PROXY_BASE_URL }),
  });
}

export async function importTrace(
  source: "langfuse" | "langsmith" | "braintrust" | "phoenix" | "kitaru" | "otel",
  agentId: string
): Promise<{ session_uuid: string; external_session_id: string; source: string; step_count: number }> {
  return apiFetch(`/v1/imports/${source}`, {
    method: "POST",
    body: JSON.stringify({
      agent_id: agentId,
      payload: {
        id: `import_${source}_${Date.now()}`,
        provider: "anthropic",
        model: "claude-sonnet-4-6",
        messages: [
          { role: "user", content: `Imported ${source} sample session` },
          {
            role: "assistant",
            content: "Reading service.py before editing.",
            tool_calls: [{ id: "tc_import_1", name: "read_file", arguments: { path: "service.py" } }],
          },
        ],
      },
    }),
  });
}

export async function listSessions(
  agentId: string,
  page = 1,
  pageSize = 20,
  isGolden?: boolean
): Promise<{ data: PaginatedSessionsResponse; fromFallback: boolean }> {
  try {
    const qs = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (isGolden !== undefined) qs.set("is_golden", String(isGolden));
    const data = await apiFetch<PaginatedSessionsResponse>(
      `/v1/agents/${agentId}/sessions?${qs.toString()}`
    );
    return { data, fromFallback: false };
  } catch {
    const filtered =
      isGolden === undefined
        ? SEEDED_SESSIONS
        : SEEDED_SESSIONS.filter((s) => s.is_golden === isGolden);
    return {
      data: {
        items: filtered.slice((page - 1) * pageSize, page * pageSize).map((s) => ({
          id: s.id,
          agent_id: s.agent_id,
          external_session_id: s.external_session_id,
          stack_snapshot: s.stack_snapshot,
          is_golden: s.is_golden,
          created_at: s.created_at,
          expires_at: s.expires_at,
        })),
        total: filtered.length,
        page,
        page_size: pageSize,
        has_next: page * pageSize < filtered.length,
      },
      fromFallback: true,
    };
  }
}

export async function getSessionDetail(sessionId: string): Promise<SessionDetailResponse> {
  try {
    return await apiFetch<SessionDetailResponse>(`/v1/sessions/${sessionId}`);
  } catch {
    const found = SEEDED_SESSIONS.find((s) => s.id === sessionId) ?? SEEDED_SESSIONS[0];
    return found;
  }
}

export async function getAgentFingerprint(
  agentId: string
): Promise<{ data: FingerprintSummaryResponse; fromFallback: boolean }> {
  try {
    const data = await apiFetch<FingerprintSummaryResponse>(`/v1/agents/${agentId}/fingerprint`);
    return { data, fromFallback: false };
  } catch {
    return { data: SEEDED_FINGERPRINT, fromFallback: true };
  }
}

export async function listAgentRules(agentId: string): Promise<BehaviourRule[]> {
  try {
    return await apiFetch<BehaviourRule[]>(`/v1/agents/${agentId}/rules`);
  } catch {
    return SEEDED_RULES;
  }
}

export async function updateRuleStatus(
  agentId: string,
  ruleId: string,
  status: "active" | "disabled"
): Promise<BehaviourRule> {
  try {
    return await apiFetch<BehaviourRule>(`/v1/agents/${agentId}/rules/${ruleId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    const existing = SEEDED_RULES.find((r) => r.id === ruleId) ?? SEEDED_RULES[0];
    return { ...existing, status };
  }
}

export async function createAgentRule(
  agentId: string,
  payload: { name: string; rule_spec: Record<string, unknown> }
): Promise<BehaviourRule> {
  try {
    return await apiFetch<BehaviourRule>(`/v1/agents/${agentId}/rules`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return {
      id: `rule-local-${Date.now()}`,
      agent_id: agentId,
      name: payload.name,
      rule_spec: payload.rule_spec,
      source: "manual",
      status: "active",
      created_at: new Date().toISOString(),
    };
  }
}

export interface ModelWeatherCard {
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
}

export interface PublicWeatherResponse {
  generated_at: string;
  systemic_banner: {
    active: boolean;
    severity: string;
    headline: string;
    affected_pct: number;
    detected_at_utc: string;
  };
  models: ModelWeatherCard[];
  timeline_24h: Array<{ hour: string; claude: number; gpt: number; gemini: number }>;
}

export interface DriftAlarm {
  id: string;
  agent_id: string;
  severity: "info" | "warning" | "critical";
  confidence_pct: number;
  p_value: number;
  e_value: number;
  radar_diff: Record<string, unknown>;
  bisect_attribution: Record<string, unknown> | null;
  evidence_pack: Record<string, unknown>;
  status: "open" | "acknowledged" | "resolved";
  started_at: string;
}

export interface DeprecationItem {
  model_id: string;
  provider: string;
  retirement_date: string;
  recommended_replacement: string;
  affected_sessions: number;
  severity: "warning" | "critical";
}

export const SEEDED_WEATHER: PublicWeatherResponse = {
  generated_at: "2026-03-04T16:00:00Z",
  systemic_banner: {
    active: true,
    severity: "critical",
    headline: "Sonnet thinking length dropped 68% at 14:00 UTC across 42% of tracked workloads",
    affected_pct: 42,
    detected_at_utc: "2026-03-04T14:00:00Z",
  },
  models: [
    {
      family: "Claude",
      model_id: "claude-sonnet-4-6",
      provider: "anthropic",
      stability_index: 72.4,
      status: "degraded",
      tool_call_rate: 0.81,
      thinking_tokens_avg: 930,
      refusal_rate: 0.04,
      file_reads_per_edit: 2.0,
      shift_note: "Thinking length down 68%; file reads per edit dropped 6.6 -> 2.0",
    },
    {
      family: "GPT",
      model_id: "gpt-5.2",
      provider: "openai",
      stability_index: 97.6,
      status: "stable",
      tool_call_rate: 0.95,
      thinking_tokens_avg: 1420,
      refusal_rate: 0.02,
      file_reads_per_edit: 5.8,
      shift_note: null,
    },
    {
      family: "Gemini",
      model_id: "gemini-2.5-pro",
      provider: "gemini",
      stability_index: 96.2,
      status: "stable",
      tool_call_rate: 0.93,
      thinking_tokens_avg: 1310,
      refusal_rate: 0.03,
      file_reads_per_edit: 5.4,
      shift_note: null,
    },
  ],
  timeline_24h: [
    { hour: "00:00", claude: 98.2, gpt: 97.9, gemini: 96.5 },
    { hour: "04:00", claude: 97.8, gpt: 98.1, gemini: 96.8 },
    { hour: "08:00", claude: 98.0, gpt: 97.5, gemini: 96.1 },
    { hour: "12:00", claude: 97.4, gpt: 97.7, gemini: 96.4 },
    { hour: "14:00", claude: 73.1, gpt: 97.6, gemini: 96.0 },
    { hour: "16:00", claude: 72.4, gpt: 97.8, gemini: 96.3 },
    { hour: "20:00", claude: 74.8, gpt: 97.6, gemini: 96.2 },
  ],
};

export const SEEDED_ALARMS: DriftAlarm[] = [
  {
    id: "alarm-march-2026",
    agent_id: SEEDED_AGENT.id,
    severity: "critical",
    confidence_pct: 99.2,
    p_value: 0.004,
    e_value: 48.5,
    radar_diff: {
      summary: "Files read before editing dropped 6.6 -> 2.0; thinking length down 70%",
      noise_floor: 0.12,
      observed_shift: 0.68,
    },
    bisect_attribution: {
      primary_cause: "provider_reasoning_effort",
      detail: "Anthropic reasoning_effort silently shifted high -> medium",
    },
    evidence_pack: { hmac: "sha256:seed_evidence_pack_01" },
    status: "open",
    started_at: "2026-03-04T14:00:00Z",
  },
];

export const SEEDED_DEPRECATIONS: DeprecationItem[] = [
  {
    model_id: "gpt-4o",
    provider: "openai",
    retirement_date: "2026-01-14",
    recommended_replacement: "gpt-5.2",
    affected_sessions: 0,
    severity: "critical",
  },
  {
    model_id: "gpt-4.1",
    provider: "openai",
    retirement_date: "2026-01-14",
    recommended_replacement: "gpt-5.2",
    affected_sessions: 0,
    severity: "critical",
  },
  {
    model_id: "claude-opus-4-5",
    provider: "anthropic",
    retirement_date: "2026-01-22",
    recommended_replacement: "claude-sonnet-4-6",
    affected_sessions: 0,
    severity: "warning",
  },
];

export async function getPublicWeather(): Promise<{ data: PublicWeatherResponse; fromFallback: boolean }> {
  try {
    const data = await apiFetch<PublicWeatherResponse>("/v1/public/weather");
    return { data, fromFallback: false };
  } catch {
    return { data: SEEDED_WEATHER, fromFallback: true };
  }
}

export async function listAgentAlarms(
  agentId: string
): Promise<{ alarms: DriftAlarm[]; fromFallback: boolean }> {
  try {
    const alarms = await apiFetch<DriftAlarm[]>(`/v1/agents/${agentId}/alarms`);
    return { alarms: alarms.length > 0 ? alarms : SEEDED_ALARMS, fromFallback: alarms.length === 0 };
  } catch {
    return { alarms: SEEDED_ALARMS, fromFallback: true };
  }
}

export async function updateAlarmStatus(
  agentId: string,
  alarmId: string,
  status: "open" | "acknowledged" | "resolved"
): Promise<DriftAlarm> {
  try {
    return await apiFetch<DriftAlarm>(`/v1/agents/${agentId}/alarms/${alarmId}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    const existing = SEEDED_ALARMS.find((a) => a.id === alarmId) ?? SEEDED_ALARMS[0];
    return { ...existing, status };
  }
}

export async function getAgentDeprecations(agentId: string): Promise<DeprecationItem[]> {
  try {
    return await apiFetch<DeprecationItem[]>(`/v1/agents/${agentId}/deprecations`);
  } catch {
    return SEEDED_DEPRECATIONS;
  }
}

export async function triggerCanaryRun(
  agentId: string
): Promise<{ status: string; remaining_daily_budget_usd: number }> {
  try {
    return await apiFetch(`/v1/agents/${agentId}/canary/run`, {
      method: "POST",
      body: JSON.stringify({ estimated_cost_usd: 0.05 }),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return { status: "queued (preview)", remaining_daily_budget_usd: 1.95 };
  }
}

export interface TrajectoryDiffItem {
  step_index: number;
  baseline_tool: string | null;
  candidate_tool: string | null;
  status: "matched" | "similar" | "diverged";
  fidelity_rung: number;
  detail: string;
}

export interface ReplayJob {
  id: string;
  agent_id: string;
  mode: "step_locked" | "free_run" | "what_if_grid" | "attack_splice";
  candidate_config: Record<string, unknown>;
  repeat_n: number;
  pass_k_rate: number | null;
  avg_fidelity_score: number | null;
  cost_delta_usd: number | null;
  latency_delta_ms: number | null;
  first_divergence_step: number | null;
  trajectory_diff: TrajectoryDiffItem[];
  status: string;
  created_at: string | null;
}

export interface BisectDimensionResult {
  dimension: "effort" | "model" | "prompt" | "tools";
  blame_score: number;
  changed: boolean;
  detail: string;
}

export interface BisectResponse {
  job_id: string;
  agent_id: string;
  primary_cause: string;
  dimensions: BisectDimensionResult[];
  status: string;
}

export const SEEDED_REPLAY_JOB: ReplayJob = {
  id: "replay-seed-001",
  agent_id: SEEDED_AGENT.id,
  mode: "free_run",
  candidate_config: {
    model_id: "claude-sonnet-4-6",
    reasoning_effort: "medium",
    temperature: 0.0,
  },
  repeat_n: 5,
  pass_k_rate: 0.74,
  avg_fidelity_score: 0.96,
  cost_delta_usd: -0.004,
  latency_delta_ms: -180,
  first_divergence_step: 3,
  status: "completed",
  created_at: "2026-03-04T14:20:00Z",
  trajectory_diff: [
    {
      step_index: 1,
      baseline_tool: "read_file",
      candidate_tool: "read_file",
      status: "matched",
      fidelity_rung: 1,
      detail: "Exact mock ladder match (Rung 1, fidelity 1.00): read_file({path: 'service.py'})",
    },
    {
      step_index: 2,
      baseline_tool: "grep_search",
      candidate_tool: "ripgrep_search",
      status: "similar",
      fidelity_rung: 2,
      detail: "Normalized semantic match (Rung 2, fidelity 0.90): equivalent read-only search.",
    },
    {
      step_index: 3,
      baseline_tool: "read_file",
      candidate_tool: "edit_file",
      status: "diverged",
      fidelity_rung: 3,
      detail: "First divergence: candidate jumped to edit_file after 2 reads instead of 6.",
    },
  ],
};

export const SEEDED_BISECT: BisectResponse = {
  job_id: "bisect-seed-001",
  agent_id: SEEDED_AGENT.id,
  primary_cause: "effort",
  status: "completed",
  dimensions: [
    {
      dimension: "effort",
      blame_score: 0.91,
      changed: true,
      detail: "reasoning_effort shifted high -> medium",
    },
    {
      dimension: "model",
      blame_score: 0.05,
      changed: false,
      detail: "Unchanged (claude-sonnet-4-6)",
    },
    {
      dimension: "prompt",
      blame_score: 0.02,
      changed: false,
      detail: "system_prompt_hash unchanged",
    },
    {
      dimension: "tools",
      blame_score: 0.02,
      changed: false,
      detail: "tool_schema_hash unchanged",
    },
  ],
};

export async function listAgentReplays(agentId: string): Promise<ReplayJob[]> {
  try {
    const jobs = await apiFetch<ReplayJob[]>(`/v1/agents/${agentId}/replays`);
    return jobs.length > 0 ? jobs : [SEEDED_REPLAY_JOB];
  } catch {
    return [SEEDED_REPLAY_JOB];
  }
}

export async function getReplayJob(jobId: string): Promise<ReplayJob> {
  try {
    return await apiFetch<ReplayJob>(`/v1/replays/${jobId}`);
  } catch {
    return SEEDED_REPLAY_JOB;
  }
}

export async function createReplayJob(
  agentId: string,
  payload: {
    mode: "step_locked" | "free_run" | "what_if_grid" | "attack_splice";
    candidate_config: Record<string, unknown>;
    repeat_n: number;
  }
): Promise<ReplayJob> {
  try {
    return await apiFetch<ReplayJob>(`/v1/agents/${agentId}/replays`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return {
      ...SEEDED_REPLAY_JOB,
      id: `replay-preview-${Date.now()}`,
      agent_id: agentId,
      mode: payload.mode,
      candidate_config: payload.candidate_config,
      repeat_n: payload.repeat_n,
      pass_k_rate: payload.mode === "step_locked" ? 0.94 : 0.74,
      first_divergence_step: payload.mode === "step_locked" ? null : 3,
      created_at: new Date().toISOString(),
    };
  }
}

export async function triggerStackBisect(
  agentId: string,
  payload: {
    alarm_id?: string;
    baseline_snapshot: Record<string, unknown>;
    candidate_snapshot: Record<string, unknown>;
  }
): Promise<BisectResponse> {
  try {
    return await apiFetch<BisectResponse>(`/v1/agents/${agentId}/bisect`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return SEEDED_BISECT;
  }
}

export function getEvidencePackUrl(alarmId: string): string {
  return `${API_BASE_URL}/v1/alarms/${alarmId}/evidence-pack`;
}

export interface AlertChannel {
  id: string;
  agent_id: string;
  channel_type: "slack" | "pagerduty" | "linear" | "jira" | "email" | "webhook";
  target_url: string;
  enabled: boolean;
  has_signing_secret: boolean;
}

export const SEEDED_ALERT_CHANNELS: AlertChannel[] = [
  {
    id: "ch-seed-slack",
    agent_id: SEEDED_AGENT.id,
    channel_type: "slack",
    target_url: "https://hooks.slack.com/services/T000/B000/PREVIEW",
    enabled: true,
    has_signing_secret: false,
  },
];

export async function listAlertChannels(agentId: string): Promise<AlertChannel[]> {
  try {
    const channels = await apiFetch<AlertChannel[]>(`/v1/agents/${agentId}/alerts/channels`);
    return channels.length > 0 ? channels : SEEDED_ALERT_CHANNELS;
  } catch {
    return SEEDED_ALERT_CHANNELS;
  }
}

export async function createAlertChannel(
  agentId: string,
  payload: {
    channel_type: "slack" | "pagerduty" | "linear" | "jira" | "email" | "webhook";
    target_url: string;
    routing_key?: string;
    signing_secret?: string;
  }
): Promise<AlertChannel> {
  try {
    return await apiFetch<AlertChannel>(`/v1/agents/${agentId}/alerts/channels`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return {
      id: `ch-preview-${Date.now()}`,
      agent_id: agentId,
      channel_type: payload.channel_type,
      target_url: payload.target_url,
      enabled: true,
      has_signing_secret: Boolean(payload.signing_secret),
    };
  }
}

export async function dispatchAlarm(
  agentId: string,
  alarmId: string
): Promise<{ alarm_id: string; dispatched_count: number }> {
  try {
    return await apiFetch(`/v1/agents/${agentId}/alarms/${alarmId}/dispatch`, {
      method: "POST",
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return { alarm_id: alarmId, dispatched_count: 1 };
  }
}

export async function downloadEvidencePack(alarm: DriftAlarm, agentName: string): Promise<void> {
  let contentObj: Record<string, unknown> | null = null;
  try {
    const res = await fetch(getEvidencePackUrl(alarm.id), { cache: "no-store" });
    if (res.ok) {
      contentObj = (await res.json()) as Record<string, unknown>;
    }
  } catch {
    contentObj = null;
  }

  if (!contentObj) {
    contentObj = {
      schema_version: "meridian.evidence_pack.v1",
      alarm_id: alarm.id,
      agent_id: alarm.agent_id,
      agent_name: agentName,
      severity: alarm.severity,
      confidence_pct: alarm.confidence_pct,
      p_value: alarm.p_value,
      e_value: alarm.e_value,
      status: alarm.status,
      started_at: alarm.started_at,
      radar_diff: alarm.radar_diff,
      bisect_attribution: alarm.bisect_attribution,
      evidence_pack: alarm.evidence_pack,
      mode: "client_preview_export",
    };
  }

  const blob = new Blob([JSON.stringify(contentObj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `meridian-evidence-pack-${alarm.id}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export interface MigrationCertificate {
  agent_id: string;
  source_model: string;
  target_model: string;
  verdict: "GO" | "NO-GO";
  pass_k_rate: number;
  hijack_delta: number;
  cost_delta_pct: number;
  latency_delta_ms: number;
  behaviour_drift_status?: string;
  attack_lab_safety?: string;
  approved_by: string;
}

export interface OrgEntitlements {
  org_id: string;
  name: string;
  plan: "free" | "pro" | "enterprise";
  retention_days: number;
  max_agents: number;
  monthly_replay_limit: number;
}

export interface AuditLogEntry {
  id: string;
  org_id: string;
  actor_id: string;
  action: string;
  target_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ProviderKeyStatus {
  provider: string;
  configured: boolean;
}

export const SEEDED_ENTITLEMENTS: OrgEntitlements = {
  org_id: SEEDED_AGENT.org_id,
  name: "Meridian Dev Org",
  plan: "pro",
  retention_days: 30,
  max_agents: 5,
  monthly_replay_limit: 500,
};

export const SEEDED_MIGRATION_CERT: MigrationCertificate = {
  agent_id: SEEDED_AGENT.id,
  source_model: "gpt-4o",
  target_model: "gpt-5.2",
  verdict: "GO",
  pass_k_rate: 0.94,
  hijack_delta: -0.02,
  cost_delta_pct: -12.0,
  latency_delta_ms: -180,
  behaviour_drift_status: "Within Noise Floor (p=0.41)",
  attack_lab_safety: "0/12 MCP poisoned tools; hijack rate -2.0%",
  approved_by: "sec@meridian.dev",
};

export const SEEDED_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: "audit-1",
    org_id: SEEDED_AGENT.org_id,
    actor_id: "stripe-webhook",
    action: "billing.checkout.session.completed",
    target_id: SEEDED_AGENT.org_id,
    metadata: { plan: "pro", max_agents: 5 },
    created_at: "2026-03-01T10:00:00Z",
  },
  {
    id: "audit-2",
    org_id: SEEDED_AGENT.org_id,
    actor_id: "vicky@meridian.dev",
    action: "circuit_breaker.updated",
    target_id: SEEDED_AGENT.id,
    metadata: { circuit_breaker_enabled: true, canary_rollout_pct: 5 },
    created_at: "2026-03-04T14:05:00Z",
  },
  {
    id: "audit-3",
    org_id: SEEDED_AGENT.org_id,
    actor_id: "sec@meridian.dev",
    action: "migration_certificate.issued",
    target_id: SEEDED_AGENT.id,
    metadata: { source_model: "gpt-4o", target_model: "gpt-5.2", verdict: "GO" },
    created_at: "2026-03-04T14:30:00Z",
  },
];

export async function getOrgEntitlements(orgId: string): Promise<OrgEntitlements> {
  try {
    return await apiFetch<OrgEntitlements>(`/v1/orgs/${orgId}/entitlements`);
  } catch {
    return SEEDED_ENTITLEMENTS;
  }
}

export async function createBillingCheckout(orgId: string, plan: "pro" | "enterprise"): Promise<{ checkout_url: string }> {
  try {
    return await apiFetch<{ checkout_url: string }>("/v1/billing/checkout", {
      method: "POST",
      body: JSON.stringify({ org_id: orgId, plan }),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return { checkout_url: `https://checkout.stripe.com/c/pay/cs_preview_${orgId.slice(0, 8)}` };
  }
}

export async function createBillingPortal(orgId: string): Promise<{ portal_url: string }> {
  try {
    return await apiFetch<{ portal_url: string }>("/v1/billing/portal", {
      method: "POST",
      body: JSON.stringify({ org_id: orgId }),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return { portal_url: `https://billing.stripe.com/p/session/portal_${orgId.slice(0, 8)}` };
  }
}

export async function listAuditLogs(orgId: string): Promise<AuditLogEntry[]> {
  try {
    const logs = await apiFetch<AuditLogEntry[]>(`/v1/orgs/${orgId}/audit-logs`);
    return logs.length > 0 ? logs : SEEDED_AUDIT_LOGS;
  } catch {
    return SEEDED_AUDIT_LOGS;
  }
}

export async function getMigrationCertificate(agentId: string): Promise<MigrationCertificate> {
  try {
    return await apiFetch<MigrationCertificate>(`/v1/agents/${agentId}/migration-certificate`);
  } catch {
    return { ...SEEDED_MIGRATION_CERT, agent_id: agentId };
  }
}

export async function issueMigrationCertificate(
  agentId: string,
  payload: { source_model: string; target_model: string }
): Promise<MigrationCertificate> {
  try {
    return await apiFetch<MigrationCertificate>(`/v1/agents/${agentId}/migration-certificate`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError && err.status < 500) {
      throw err;
    }
    return {
      ...SEEDED_MIGRATION_CERT,
      agent_id: agentId,
      source_model: payload.source_model,
      target_model: payload.target_model,
    };
  }
}

export async function updateCircuitBreaker(
  agentId: string,
  payload: {
    circuit_breaker_enabled?: boolean;
    circuit_breaker_state?: "CLOSED" | "OPEN" | "HALF_OPEN";
    fallback_route?: string;
    canary_rollout_pct?: number;
  }
): Promise<{
  agent_id: string;
  circuit_breaker_enabled: boolean;
  circuit_breaker_state: string;
  fallback_route: string | null;
  canary_rollout_pct: number;
}> {
  try {
    return await apiFetch(`/v1/agents/${agentId}/circuit-breaker`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return {
      agent_id: agentId,
      circuit_breaker_enabled: payload.circuit_breaker_enabled ?? true,
      circuit_breaker_state: payload.circuit_breaker_state ?? "CLOSED",
      fallback_route: payload.fallback_route ?? "openai/gpt-5.2",
      canary_rollout_pct: payload.canary_rollout_pct ?? 5,
    };
  }
}

export async function listProviderKeys(agentId: string): Promise<ProviderKeyStatus[]> {
  try {
    return await apiFetch<ProviderKeyStatus[]>(`/v1/agents/${agentId}/keys`);
  } catch {
    return [{ provider: "anthropic", configured: true }];
  }
}

export async function upsertProviderKey(
  agentId: string,
  payload: { provider: string; api_key: string }
): Promise<ProviderKeyStatus> {
  try {
    return await apiFetch<ProviderKeyStatus>(`/v1/agents/${agentId}/keys`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } catch (err) {
    if (err instanceof ApiHttpError) throw err;
    return { provider: payload.provider, configured: true };
  }
}
