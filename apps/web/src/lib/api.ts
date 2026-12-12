export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "http://localhost:8000";

export const PROXY_BASE_URL =
  process.env.NEXT_PUBLIC_PROXY_URL?.replace(/\/+$/, "") || "https://proxy.meridian.dev";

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

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${await res.text()}`);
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
  } catch {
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
  } catch {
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
