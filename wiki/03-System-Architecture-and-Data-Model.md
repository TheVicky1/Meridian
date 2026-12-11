# System Architecture & Data Model

*"Proxy in, statistics out. Every part runs on open-source tools and a laptop."*

---

## 1. End-to-End System Topology (Inline vs. Out-of-Band)

```mermaid
flowchart LR
    Agent["Customer AI Agent<br/>(Codex / Refund Bot / Custom)"] -->|"Live Traffic<br/>OPENAI_BASE_URL"| Proxy["Meridian Proxy<br/>(FastAPI + httpx, <5ms Fail-Open + Circuit Breaker)"]
    Proxy -->|"Forward TLS Stream"| Providers["LLM Providers<br/>(Anthropic / OpenAI / Gemini / Bedrock / Vertex)"]
    Proxy -.->|"Async Tee (Out-of-Band)"| Ingest["Ingestion & PII Scrubber<br/>(Session Stitcher + Stack Snapshot)"]
    Ingest --> DB[("PostgreSQL 16<br/>Open Cassettes + Fingerprints + Ledger")]
    DB --> FP["Fingerprint Engine<br/>(NumPy + Behaviour Rules)"]
    FP --> Drift["Drift & Canary Engine<br/>(APScheduler + Twin-Sample + E-Values + FDR)"]
    Drift -->|"Hourly Tests (BYOK Vault)"| Providers
    DB --> Replay["Replay, Attack Lab & Stack Bisect<br/>(5-Rung Mock Ladder + Write Guard)"]
    Replay -->|"Safe Simulated Runs"| Providers
    Drift --> Outputs["Outputs<br/>(Next.js + Recharts Dashboard, Slack/PagerDuty,<br/>Evidence Pack, GitHub CI Gate)"]
    Drift -.->|"Anonymized Numeric Deltas Only"| Network["Global Drift Network<br/>(Model Change Index)"]
```

---

## 2. Dual-Key Request Lifecycle (Sequence Diagram)

```mermaid
sequenceDiagram
    autonumber
    participant App as Customer Agent
    participant Proxy as Meridian Proxy (Layer 0/5)
    participant LLM as Upstream Provider
    participant Worker as Async Workers (Layers 1-4)

    Note over App,LLM: INLINE PATH (< 5ms overhead, Fail-Open)
    App->>Proxy: POST /a/{agent_id}/openai/v1/chat/completions (Bearer sk-live)
    Proxy->>Proxy: Check Layer 5 Circuit Breaker / Canary Rollout % (20ms cap)
    Proxy->>LLM: Forward request + Bearer sk-live (in-memory only)
    LLM-->>Proxy: SSE Stream chunks
    Proxy-->>App: Stream response immediately (never blocks on DB)

    Note over Proxy,Worker: OUT-OF-BAND PATH (Background)
    Proxy-)Worker: Tee bounded trace (no live API key stored)
    Worker->>Worker: Stitch session, scrub PII (<<EMAIL_1>>), stamp Stack Snapshot
    Worker->>Worker: Save Open Cassette v1.0 & extract 8-axis Action Fingerprint
    Worker->>LLM: Hourly Canary / Replay (uses Encrypted BYOK Vault + daily spend cap)
    Worker->>Worker: Run Twin-Sample + E-value + FDR -> Alert / Stack Bisect / Evidence Pack
```

---

## 3. PostgreSQL 16 Entity-Relationship Model (10 Core Tables)

```mermaid
erDiagram
    organizations ||--o{ agents : owns
    organizations ||--o{ encrypted_provider_keys : stores
    organizations ||--o{ usage_ledger : meters
    organizations ||--o{ audit_logs : records
    agents ||--o{ sessions : captures
    agents ||--o{ fingerprints : profiles
    agents ||--o{ behaviour_rules : enforces
    agents ||--o{ drift_alarms : triggers
    agents ||--o{ replay_jobs : runs
    sessions ||--o{ fingerprints : yields
```

| Table | Purpose & Key Columns |
| :--- | :--- |
| `organizations` | `plan` (`free | pro | enterprise`), Stripe IDs, `retention_days` (`7 | 30 | 365`), `max_agents`, `monthly_replay_limit` |
| `agents` | `ingestion_token_hash`, `circuit_breaker_enabled`, `circuit_breaker_state`, `fallback_route`, `canary_rollout_pct`, `max_daily_canary_spend_usd` |
| `encrypted_provider_keys` | AES-256-GCM envelope-encrypted BYOK keys (`ciphertext`, `key_nonce`) for background jobs only |
| `sessions` | `stack_snapshot` JSONB, `cassette` (`OpenCassetteV1`), `is_golden`, `expires_at` (indexed for TTL Reaper) |
| `fingerprints` | `vector` (`ActionFingerprintVector`), `rule_violations` |
| `behaviour_rules` | `rule_spec`, `source` (`manual | auto_mined`), `status` (`suggested | active | disabled`) |
| `drift_alarms` | `severity`, `confidence_pct`, `p_value`, `e_value`, `radar_diff`, `bisect_attribution`, `evidence_pack` |
| `replay_jobs` | `mode`, `candidate_config`, `repeat_n`, `pass_k_rate`, `avg_fidelity_score`, `cost_delta_usd`, `latency_delta_ms` |
| `usage_ledger` | Tracks `canary_spend` and `replay_run` metering against plan & daily spend caps |
| `audit_logs` | Immutable append-only EU AI Act compliance trail |

---

## 4. Open Cassette `v1.0` Format

```json
{
  "cassette_version": "1.0",
  "session_id": "sess_01J...",
  "agent_id": "ag_9f2a...",
  "created_at": "2026-12-12T02:00:00Z",
  "stack_snapshot": {
    "model_id": "claude-sonnet-4-6",
    "provider": "anthropic",
    "region": "us-east-1",
    "api_version": "2026-01-01",
    "temperature": 0.0,
    "reasoning_effort": "high",
    "system_prompt_hash": "sha256:4f8b...",
    "tool_schema_hash": "sha256:91d0..."
  },
  "steps": [
    { "step_index": 0, "role": "user", "content": "Refund order <<ORDER_1>>" },
    {
      "step_index": 1,
      "role": "assistant",
      "thinking_tokens": 1420,
      "tool_calls": [{ "id": "tc_1", "name": "check_order", "arguments": { "order_id": "<<ORDER_1>>" }, "is_mutating": false }],
      "latency_ms": 1150,
      "cost_usd": 0.008
    }
  ]
}
```

---

## 5. Complete API Contract Surface

### Proxy Endpoints (`apps/proxy`)
* `POST /a/{agent_id}/openai/v1/{subpath}` - OpenAI passthrough + SSE tee
* `POST /a/{agent_id}/anthropic/v1/{subpath}` - Anthropic passthrough + SSE tee
* `POST /a/{agent_id}/gemini/v1beta/{subpath}` - Gemini passthrough + SSE tee

### Control Plane REST API (`apps/api`)
* `POST /v1/agents`, `GET /v1/agents`, `GET /v1/agents/{id}` - Agent lifecycle & entitlement gating
* `POST /v1/agents/{id}/keys` - Encrypted BYOK key vault & daily spend cap
* `POST /v1/imports/{source}` - Trace import (`langfuse | langsmith | braintrust | phoenix | kitaru | otel`)
* `GET  /v1/agents/{id}/sessions`, `GET /v1/agents/{id}/fingerprint`, `POST /v1/agents/{id}/rules`
* `POST /v1/agents/{id}/canary/run`, `POST /v1/agents/{id}/replays`, `GET /v1/replays/{job_id}`
* `POST /v1/agents/{id}/bisect`, `GET /v1/alarms/{id}/evidence-pack`, `GET /v1/agents/{id}/migration-certificate`
* `POST /v1/ci/gate`, `GET /v1/public/weather`, `POST /v1/billing/webhook`
