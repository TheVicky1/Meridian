# Meridian - Production System Architecture & Technical Blueprint

> **Stack Thesis (from Slide 7):** *"Proxy in, statistics out. Every part runs on open-source tools and a laptop."*  
> **Companion Doc:** See [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) for product strategy, layers, user flow, pricing (`$0 / $99 / Custom`), and pitch.

---

## 1. Confirmed Open-Source Tech Stack

| Layer / Role | Technology | Why Chosen |
| :--- | :--- | :--- |
| **Proxy & API Gateway** | **Python 3.12 + FastAPI + `httpx`** | Async non-blocking I/O, native SSE streaming passthrough, sub-5ms overhead, easy TLS forwarding. |
| **Primary Data & Session Store** | **PostgreSQL 16** (+ `pgvector` optional for nearest-match mocks) | ACID metadata, JSONB for Open Cassettes & Stack Snapshots, partitionable by `created_at` for plan TTLs. *(Cold archive to S3/GCS Parquet at scale).* |
| **Fingerprint & Drift Math** | **NumPy + SciPy** | Vectorized Action Fingerprints, permutation tests, energy distance, Benjamini-Hochberg FDR, e-values. |
| **Job Scheduler & Workers** | **APScheduler** (+ async task queue / Redis optional at scale) | Runs hourly Workload Canaries, Logprob Canaries, Noise Floor Calibration, and Replay/Bisect jobs. |
| **Dashboard & Public Index** | **Next.js (App Router) + Tailwind CSS + Recharts** | SSR + dark mode + keyboard shortcuts + 8-axis Radar Diffs & Trajectory Diff viewers. |
| **Schema & Telemetry** | **OpenTelemetry (OTel GenAI semantic conventions)** | Standardized trace/span export & import compatibility with Langfuse, LangSmith, Arize Phoenix, Datadog. |
| **Packaging & Deployment** | **Docker + Docker Compose** | Single-command local dev, VPC self-hosting, and cloud container deployment. |

---

## 2. High-Level System Topology (Inline vs. Out-of-Band)

```text
                        ┌──────────────────────────────────────────────────────┐
                        │                 INLINE (< 5 ms p99)                  │
  Customer Agent ──────►│  Meridian Proxy (FastAPI + httpx)                    │──────► Anthropic / OpenAI /
  (OPENAI_BASE_URL)     │   1. Validate X-Meridian-Key (agent_id, plan)        │        Gemini / Bedrock /
                        │   2. Check Layer 5 Circuit Breaker / Canary Route    │        Vertex / OpenRouter
                        │   3. Forward Authorization: Bearer <key> in memory   │
                        │   4. Stream SSE chunks back immediately (fail-open)  │
                        └──────────────────────────┬───────────────────────────┘
                                                   │ Async Tee (fire-and-forget)
                                                   ▼
                        ┌──────────────────────────────────────────────────────┐
                        │              OUT-OF-BAND (ASYNCHRONOUS)              │
                        │                                                      │
                        │  [Ingestion Worker]                                  │
                        │   • Session stitching (X-Meridian-Session-Id)        │
                        │   • Consistent PII scrubbing (<<EMAIL_01>>)          │
                        │   • Stack Snapshot hashing (prompt, tools, effort)   │
                        │   • Save Open Cassette ──► Postgres (+ S3 cold)      │
                        │                                                      │
                        │  [Fingerprint Engine (NumPy/SciPy)]                  │
                        │   • Extract Action Vector + Coding-Agent Pack        │
                        │   • Check Behaviour Rules + Mine Auto-Rules          │
                        │                                                      │
                        │  [APScheduler Canary & Replay Workers]               │
                        │   • Decrypt BYOK key from KMS/AES-256 Vault          │
                        │   • Enforce max_daily_canary_spend cap               │
                        │   • Logprob Canary ──► Golden Set Workload Canary    │
                        │   • Twin-Sample + E-value + FDR Drift Test           │
                        │   • Replay Lab (5-Rung Mock Ladder + Write Guard)    │
                        │   • Attack Lab (Injection Splice + MCP Poisoning)    │
                        │   • Stack Bisect ──► Evidence Pack                   │
                        │                                                      │
                        │  [Outputs & Control Plane]                           │
                        │   • Next.js Dashboard + Public Model Change Index    │
                        │   • Slack / PagerDuty / Linear / GitHub CI Gate      │
                        │   • Anonymized numeric deltas ──► Drift Network      │
                        └──────────────────────────────────────────────────────┘
```

---

## 3. Component Deep-Dive

### 3.1 Meridian Proxy (`apps/proxy`)
* **Provider Adapters:** Unified routing for `/a/{agent_id}/openai/v1/*`, `/a/{agent_id}/anthropic/v1/*`, and `/a/{agent_id}/gemini/v1beta/*`.
* **Dual-Key Security Model:**
  * **Live Traffic:** Reads `Authorization` / `x-api-key` header in memory, forwards over TLS, and **never persists live API keys to disk or logs**.
  * **Background Jobs (Canaries / Replays / Bisect):** Uses a separate **Encrypted BYOK Vault** (`encrypted_provider_keys` table, envelope-encrypted with AES-256-GCM / KMS) decrypted only inside worker memory.
* **Fail-Open Guarantee:** If the async tee queue, PII scrubber, or Postgres write throws an error or times out, the proxy **logs a local warning and continues streaming the LLM response** to the customer untouched.
* **SSE Streaming & Caching Telemetry:** Parses `text/event-stream` chunks on the fly in a background buffer to reconstruct full assistant text, `tool_calls` deltas, `thinking` blocks, `usage` tokens, and `cache_read_input_tokens` / `cache_creation_input_tokens`.
* **Attachment Hashing:** Binary/image/PDF payloads are SHA-256 hashed for reproducibility without bloating storage.
* **Layer 5 Inline Enforcement:**
  * **Circuit Breaker:** If `agent.circuit_breaker_state == 'TRIPPED'`, rewrites the upstream base URL/model to `agent.fallback_route` (e.g., `anthropic` → `bedrock` or `openai/gpt-4.1`).
  * **Shadow / Canary Rollout:** If `agent.canary_pct > 0`, hashes `session_id` deterministically to route `X%` of traffic to the candidate model/prompt.

### 3.2 Ingestion, PII Scrubbing & Open Cassette Format (`packages/cassette_schema`)
* **Session Stitching:** Groups multiple LLM turns and tool results into one `Session` using `X-Meridian-Session-Id` header, W3C `traceparent`, or fallback `(agent_id + user_id + time_window)`.
* **Consistent PII Tokenization:** Regex + NER scrubber replaces emails, bearer tokens, credit cards, phone numbers, and SSNs with deterministic per-session tokens (`<<EMAIL_1>>`, `<<API_KEY_1>>`) using a session-scoped HMAC map (discarded after scrubbing), preserving referential integrity across turns during replay.
* **Stack Snapshot (`stack_snapshot`):**
  ```json
  {
    "model_id": "claude-sonnet-4-6",
    "provider": "anthropic",
    "region": "us-east-1",
    "api_version": "2026-01-01",
    "system_fingerprint": "fp_98a2c1",
    "temperature": 0.2,
    "reasoning_effort": "high",
    "system_prompt_hash": "sha256:4f8b...",
    "tool_schema_hash": "sha256:91d0...",
    "sdk_harness_version": "anthropic-py/0.49.0"
  }
  ```
* **Open Cassette Format (`v1.0`):**
  ```json
  {
    "cassette_version": "1.0",
    "session_id": "sess_01J...",
    "agent_id": "ag_9f2a...",
    "created_at": "2026-12-12T02:00:00Z",
    "stack_snapshot": { "...": "..." },
    "steps": [
      {
        "step_index": 0,
        "role": "user",
        "content": "Refund order <<ORDER_1>>",
        "timestamp_ms": 0
      },
      {
        "step_index": 1,
        "role": "assistant",
        "thinking_tokens": 1420,
        "tool_calls": [
          { "id": "tc_1", "name": "check_order", "arguments": { "order_id": "<<ORDER_1>>" }, "is_mutating": false }
        ],
        "latency_ms": 1150,
        "cost_usd": 0.008
      },
      {
        "step_index": 2,
        "role": "tool",
        "tool_call_id": "tc_1",
        "name": "check_order",
        "output": { "status": "delivered", "amount": 49.00 }
      }
    ],
    "otel_trace_id": "4bf92f3577b34da6a3ce929d0e0e4736"
  }
  ```

### 3.3 Behaviour Fingerprint & Rules Engine (`apps/worker/fingerprint`)
* **Action Vector Extraction (`NumPy`):**
  * `step_count`, `tool_call_count`, `unique_tools_used`, `tool_sequence` (list of tool names)
  * `read_before_write_ratio`, `files_read_before_edit`, `tests_run_before_done` (Coding-Agent Pack)
  * `checks_before_write_actions` (e.g., `check_order` before `issue_refund`)
  * `thinking_tokens`, `output_tokens`, `refusal_flag`, `clarifying_question_flag`, `retry_count`, `error_count`, `stop_reason`
  * `latency_ms`, `cost_usd`
* **8-Axis Radar Normalization:** Normalizes each axis relative to the agent's Baseline Week (`1.0` = baseline mean) so `Recharts` renders the exact 8-axis Radar Diff (`File reads per edit`, `Thinking length`, `Tests run before done`, `Checks before write actions`, `Steps per task`, `Cost per task`, `Refusal rate`, `Latency`).
* **Behaviour Rules & Auto-Rule Miner:**
  * Evaluates declarative rules (`precedes(check_order, issue_refund)`, `domain_allowlist(send_email, "@acme.com")`) on every session.
  * Periodically scans historical cassettes for 100%-invariant sequential pairs (`AgentRR`-style) and surfaces them as suggested rules.

### 3.4 Canary & Statistical Drift Engine (`apps/worker/drift`)
* **Golden Set Picker:** K-means / tool-path clustering over recent cassettes to pick 20–50 diverse sessions covering all tools and edge cases.
* **Noise Floor Calibration:** Replays Golden Set $N$ times (e.g., $N=5$) against the baseline setup to compute the empirical null distribution of fingerprint distances ($\mu_{\text{noise}}, \sigma_{\text{noise}}$).
* **Two-Stage Detection:**
  1. **Logprob Canary (Hourly cheap tripwire):** Sends 1-token deterministic probes to providers supporting logprobs (`< $0.01/hr`). Flags immediate full check on KL/TV shift.
  2. **Workload Canary (`APScheduler`):** Replays Golden Set against the live provider using mocked cassette tool outputs.
* **Statistical Tests (`SciPy`):**
  * **Twin-Sample Test:** Multivariate **Energy Distance** + **1,000-iteration Permutation Test** comparing Baseline vs. Current fingerprint vectors → outputs exact `p_value` and `confidence_pct`.
  * **Always-On Sentinel (E-values):** Converts sequential test statistics into an **e-process** ($E_t = \prod_{i=1}^t e_i$) so hourly testing never suffers from multiple-testing false positives. Resets baseline cleanly when a drift event is confirmed/acknowledged.
  * **Benjamini-Hochberg FDR Control:** Controls false discovery rate across the 8+ individual axes so minor random noise on one metric doesn't page on-call.
* **Drift Network Aggregator:** Strips all text/customer IDs and publishes `{ provider, model_id, region, timestamp_bucket, metric_deltas }` to the global aggregator; flags systemic provider outages when $\ge K$ independent orgs shift simultaneously.

### 3.5 Replay Lab, Attack Lab & Stack Bisect (`apps/worker/replay`)
* **Write-Safety Guard:** Any tool marked `is_mutating: true` (or matching `refund|charge|pay|email|delete|drop|write|update`) is **strictly blocked** from live execution during replay.
* **5-Rung Mock Ladder + Fidelity Score:**
  1. **Rung 1 - Exact Match (`1.00` weight):** Identical `tool_name` + canonical JSON arguments found in the cassette.
  2. **Rung 2 - Normalized Match (`0.90` weight):** Matches after whitespace/case/type normalization.
  3. **Rung 3 - Nearest Similar Recording (`0.75` weight):** Cosine/edit-distance match across the org's historical tool-call archive.
  4. **Rung 4 - Constrained State-Based Simulation (`0.50` weight):** Uses the **Stateful Mock Overlay** (in-memory dict updated by blocked writes during the replay) + constrained schema generator.
  5. **Rung 5 - Stop (`0.00` weight):** Safely halts the step and marks `incomplete_mock`.
  * Session **Fidelity Score** = mean rung weight across all tool calls in the replay.
* **Replay Modes:** `Step-Locked` (injects recorded history up to step $t$), `Free-Run` (marks `first_divergence_step`), `Repeat Runs` ($N$ runs → computes **$\text{Pass}^k$**), `What-If Grid` (`Model × Prompt × Effort × Temp`).
* **Attack Lab (`Module E`):**
  * **Injection Splice:** Injects *AgentDojo* / adaptive prompt-injection payloads inside recorded tool outputs (web pages, emails, files) and measures `hijack_success_rate` vs. `over_refusal_rate`.
  * **Tool / MCP Poisoning:** Mutates tool descriptions / MCP metadata to test unauthorized tool invocation.
* **Root Cause & Stack Bisect (`Module F`):**
  * Compares `stack_snapshot` hashes between Baseline and Current. If hashes differ → flags customer code/config.
  * If hashes match → runs **Stack Bisect** across `[reasoning_effort, model_id, system_prompt, provider_route]` on a Golden Set subset to compute **percentage cause attribution** (e.g., `effort 91% | model 5% | prompt 2% | tools 2%`) and generates the signed JSON/PDF **Evidence Pack**.

---

## 4. PostgreSQL Schema (Core Tables)

```sql
-- Organizations & Stripe Billing
CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'free' CHECK (plan IN ('free', 'pro', 'enterprise')),
  stripe_customer_id TEXT UNIQUE,
  stripe_subscription_id TEXT,
  retention_days INT NOT NULL DEFAULT 7,
  max_agents INT NOT NULL DEFAULT 1,
  monthly_replay_limit INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Monitored Customer Agents
CREATE TABLE agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  ingestion_token_hash TEXT NOT NULL UNIQUE,
  default_provider TEXT NOT NULL,
  circuit_breaker_enabled BOOLEAN NOT NULL DEFAULT false,
  circuit_breaker_state TEXT NOT NULL DEFAULT 'CLOSED' CHECK (circuit_breaker_state IN ('CLOSED', 'TRIPPED')),
  fallback_route JSONB, -- e.g. {"provider": "bedrock", "model": "anthropic.claude-sonnet-4-6"}
  canary_rollout_pct INT NOT NULL DEFAULT 0 CHECK (canary_rollout_pct BETWEEN 0 AND 100),
  max_daily_canary_spend_usd NUMERIC(10,2) NOT NULL DEFAULT 2.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Encrypted BYOK Provider Keys (for background canaries & replays ONLY)
CREATE TABLE encrypted_provider_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  ciphertext BYTEA NOT NULL,
  key_nonce BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (org_id, provider)
);

-- Recorded Sessions (Open Cassettes)
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  external_session_id TEXT,
  stack_snapshot JSONB NOT NULL,
  cassette JSONB NOT NULL, -- Open Cassette v1.0 (or pointer to S3 at scale)
  is_golden BOOLEAN NOT NULL DEFAULT false,
  expires_at TIMESTAMPTZ NOT NULL, -- Enforced by TTL reaper per org.retention_days
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_sessions_agent_created ON sessions (agent_id, created_at DESC);

-- Extracted Action Fingerprints
CREATE TABLE fingerprints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  vector JSONB NOT NULL, -- 8-axis + coding-agent metrics
  rule_violations JSONB NOT NULL DEFAULT '[]',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Behaviour Rules (Manual & Auto-Learned)
CREATE TABLE behaviour_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  rule_spec JSONB NOT NULL, -- e.g. {"type": "precedes", "first": "check_order", "second": "issue_refund"}
  source TEXT NOT NULL CHECK (source IN ('manual', 'auto_mined')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('suggested', 'active', 'disabled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Canary Runs & Drift Alarms
CREATE TABLE drift_alarms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  confidence_pct NUMERIC(5,2) NOT NULL,
  p_value DOUBLE PRECISION NOT NULL,
  e_value DOUBLE PRECISION NOT NULL,
  radar_diff JSONB NOT NULL, -- 8-axis baseline vs current
  bisect_attribution JSONB,  -- e.g. {"effort": 0.91, "model": 0.05, "prompt": 0.02, "tools": 0.02}
  evidence_pack JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'acknowledged', 'resolved')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Replay & Attack Lab Jobs
CREATE TABLE replay_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  mode TEXT NOT NULL CHECK (mode IN ('step_locked', 'free_run', 'what_if_grid', 'attack_splice', 'bisect')),
  candidate_config JSONB NOT NULL,
  repeat_n INT NOT NULL DEFAULT 1,
  pass_k_rate NUMERIC(5,4),
  avg_fidelity_score NUMERIC(5,4),
  cost_delta_usd NUMERIC(10,4),
  latency_delta_ms INT,
  results JSONB,
  status TEXT NOT NULL DEFAULT 'queued',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Spend Guardrail & Monthly Replay Metering Ledger
CREATE TABLE usage_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES agents(id) ON DELETE SET NULL,
  usage_type TEXT NOT NULL CHECK (usage_type IN ('canary_spend', 'replay_run')),
  amount NUMERIC(10,4) NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_usage_org_date ON usage_ledger (org_id, usage_type, recorded_at DESC);

-- Immutable Compliance & Audit Trail (EU AI Act G5 + Enterprise RBAC)
CREATE TABLE audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL, -- e.g. 'migration_cert.approved', 'circuit_breaker.tripped', 'key.rotated'
  target_id TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

---

## 5. Core API Contracts

### Proxy Endpoints (`apps/proxy`)
* `POST /a/{agent_id}/openai/v1/chat/completions` - OpenAI passthrough + SSE tee
* `POST /a/{agent_id}/anthropic/v1/messages` - Anthropic passthrough + SSE tee
* `POST /a/{agent_id}/gemini/v1beta/models/{model}:generateContent` - Gemini passthrough

### Control Plane REST API (`apps/api`)
* `POST /v1/agents` - Create monitored agent (enforces `max_agents` entitlement)
* `POST /v1/agents/{id}/keys` - Store encrypted BYOK provider key + daily spend cap
* `GET  /v1/agents/{id}/sessions` - Paginated sessions with a summary per row (`title`, `step_count`, `duration_ms`, `cost_usd`); filters `is_golden`, `since_hours`
* `POST /v1/imports/{source}` - Import traces from `langfuse | langsmith | kitaru | otel`
* `GET  /v1/agents/{id}/fingerprint` - Baseline vs. current 8-axis Radar + rule violation summary
* `POST /v1/agents/{id}/canary/run` - Trigger immediate Workload Canary + Noise Floor test
* `POST /v1/agents/{id}/replays` - Launch Replay Lab / Attack Lab job (Write-Safety Guard ON)
* `POST /v1/agents/{id}/bisect` - Run Stack Bisect & generate signed Evidence Pack
* `GET  /v1/agents/{id}/migration-certificate` - Generate Go/No-Go Migration Certificate
* `POST /v1/ci/gate` - GitHub Action endpoint returning `200 PASS` or `422 REGRESSION_DETECTED`
* `GET  /v1/public/weather` - Public **AI Behaviour Weather Report / Model Change Index** feed
* `POST /v1/billing/webhook` - Stripe webhook handler updating `plan`, `max_agents`, `retention_days`

---

## 6. Monorepo Directory Structure (3-Person Ownership)

```text
Meridian/
├── docker-compose.yml              # Postgres, Proxy, Worker, Web (one-command local/self-host)
├── PROJECT_CONTEXT.md              # Product, layers, user flow, business model, pitch
├── ARCHITECTURE.md                 # This technical blueprint
├── ROADMAP.md                      # Merge-conflict-free 2-person roadmap (Vicky & Abhinav)
├── marketing_page/                 # [Abhinav] Standalone public landing page + interactive clicker demo + "Enter the Explorer" redirect to apps/web (see marketing_page/marketing_page.md)
├── packages/
│   └── cassette_schema/            # Shared Pydantic/JSON Schema for Open Cassette v1.0 & OTel mapping
├── apps/
│   ├── proxy/                      # [Person 1] FastAPI + httpx fail-open streaming proxy + Circuit Breaker
│   ├── api/                        # [Person 3] FastAPI Control Plane REST API, Stripe webhooks, Auth/RBAC, CI Gate
│   ├── worker/                     # [Person 1 & 2]
│   │   ├── ingestion/              # [Person 1] PII scrubber, session stitcher, importers
│   │   ├── replay/                 # [Person 1] Step-locked/Free-run, 5-rung Mock Ladder, Write Guard, Attack Lab
│   │   ├── fingerprint/            # [Person 2] NumPy action extractor, Coding-Agent Pack, Auto-Rule miner
│   │   ├── drift/                  # [Person 2] APScheduler canaries, Noise Floor, Twin-Sample/E-value/FDR, Drift Network
│   │   └── root_cause/             # [Person 2] Stack Bisect, Counterfactual Blame, Evidence Pack
│   └── web/                        # [Person 3] Next.js + Tailwind + Recharts Dashboard, Weather Report, Billing UI
└── .github/
    └── actions/meridian-gate/      # [Person 3] Statistical CI Gate GitHub Action
```

---

## 7. Security, Privacy & Failure-Mode Checklist
1. **Live keys never touch disk:** Only encrypted BYOK vault keys (explicitly added for background jobs) are persisted using AES-256-GCM / KMS.
2. **Fail-open proxy:** Recording/DB failures never block or 500 a customer's production LLM call.
3. **Zero live side effects in replay:** Write-Safety Guard blocks mutating tools by default; cannot be bypassed without explicit confirmation.
4. **Spend protection:** Every background canary/replay checks `today_spend < agent.max_daily_canary_spend_usd` before calling the provider.
5. **No noisy alerts:** Alarms require exceeding calibrated Noise Floor + passing E-value sequential threshold + Benjamini-Hochberg FDR control.
6. **Plan enforcement:** `POST /agents`, Storage TTL Reaper, Replay Queue, and Circuit Breaker all verify `organizations.plan` entitlements server-side.
