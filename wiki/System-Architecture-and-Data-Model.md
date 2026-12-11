# System Architecture & Data Model

*"Proxy in, statistics out. Every part runs on open-source tools and a laptop."*

---

## 1. Inline vs. Out-of-Band Topology

```mermaid
flowchart LR
    Agent["Customer AI Agent"] -->|"OPENAI_BASE_URL"| Proxy["Meridian Proxy<br/>(FastAPI + httpx, <5ms Fail-Open)"]
    Proxy -->|"Forward TLS Stream"| Providers["LLM Providers<br/>(OpenAI / Anthropic / Gemini / Bedrock / Vertex)"]
    Proxy -.->|"Async Tee (Out-of-Band)"| Ingest["Ingestion & PII Scrubber"]
    Ingest --> DB[("PostgreSQL 16<br/>Open Cassettes + Fingerprints + Ledger")]
    DB --> FP["Fingerprint Engine (NumPy)"]
    FP --> Drift["Drift Engine (APScheduler + SciPy)"]
    Drift -->|"Hourly Canaries (BYOK Vault)"| Providers
    DB --> Replay["Replay, Attack Lab & Stack Bisect"]
    Drift --> Outputs["Dashboard, Alerts, Evidence Pack, CI Gate"]
    Drift -.->|"Anonymized Numeric Deltas"| Network["Global Drift Network"]
```

---

## 2. Technology Stack

| Component | Technology | Role |
| :--- | :--- | :--- |
| **Proxy & Control Plane** | Python 3.12, FastAPI, `httpx` | HTTP/2 SSE streaming passthrough, Circuit Breaker routing, REST API |
| **Database** | PostgreSQL 16 + Alembic | `JSONB` Open Cassettes, Stack Snapshots, Fingerprints, Usage Ledger, Audit Logs |
| **Math & Drift Engine** | `NumPy`, `SciPy` | Action Vectors, Energy Distance, Permutation Tests, E-values, BH-FDR |
| **Scheduler & Workers** | `APScheduler`, SQLAlchemy 2.0 | Hourly Workload/Logprob Canaries, TTL Reaper, Replay & Bisect workers |
| **Dashboard & Marketing** | Next.js (App Router), Tailwind CSS, Recharts | 8-Axis Radar Diff, Trajectory Diff, Public `/weather` Index, `marketing_page/` |
| **Telemetry & Packaging** | OpenTelemetry GenAI, Docker | OTLP span import/export, multi-stage Docker Compose & VPC self-hosting |

---

## 3. PostgreSQL 16 Schema (10 Core Tables)

1. `organizations` - `plan` (`free | pro | enterprise`), Stripe IDs, `retention_days` (`7 | 30 | 365`), `max_agents`, `monthly_replay_limit`.
2. `agents` - `ingestion_token_hash`, `circuit_breaker_enabled`, `circuit_breaker_state`, `fallback_route`, `canary_rollout_pct`, `max_daily_canary_spend_usd`.
3. `encrypted_provider_keys` - AES-256-GCM envelope-encrypted BYOK keys (`ciphertext`, `key_nonce`).
4. `sessions` - `stack_snapshot`, `cassette` (`OpenCassetteV1`), `is_golden`, `expires_at` (indexed for TTL Reaper).
5. `fingerprints` - `vector` (`ActionFingerprintVector`), `rule_violations`.
6. `behaviour_rules` - `rule_spec`, `source` (`manual | auto_mined`), `status` (`suggested | active | disabled`).
7. `drift_alarms` - `severity`, `confidence_pct`, `p_value`, `e_value`, `radar_diff`, `bisect_attribution`, `evidence_pack`.
8. `replay_jobs` - `mode`, `candidate_config`, `repeat_n`, `pass_k_rate`, `avg_fidelity_score`, `cost_delta_usd`, `latency_delta_ms`.
9. `usage_ledger` - Tracks `canary_spend` and `replay_run` metering against plan & daily spend caps.
10. `audit_logs` - Immutable append-only EU AI Act compliance trail.
