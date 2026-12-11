# Architectural Decisions & Tradeoffs (ADRs)

Every major structural choice in Meridian was made deliberately to maximize **production reliability, statistical rigor, developer adoption speed, and unit economics**.

---

## ADR-01: One-Line HTTP Proxy vs. Language-Specific SDKs
* **Decision:** Capture traffic via a language-agnostic **HTTP/2 reverse proxy** (`FastAPI` + `httpx`) by changing 1 environment variable (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / Gemini base URL).
* **Why:** Competitors (Raindrop, EvalShift, Kitaru) require SDK decorators or language-specific instrumentation (Python-only or JS-only). A proxy works in **any language or framework** (Go, Rust, TypeScript, Python, Claude Code, Codex) in 60 seconds, and enables **Layer 5 Circuit Breaker failover** without code redeploys.
* **Tradeoff:** Internal framework graph state (e.g., LangGraph node names) isn't visible at the HTTP layer alone.
* **Mitigation:** We support W3C `traceparent` + `X-Meridian-Session-Id` headers, trace importers (`Langfuse`, `LangSmith`, `OTel`), and optional 5-line framework hooks on the roadmap.

## ADR-02: Action Fingerprinting vs. LLM-as-a-Judge
* **Decision:** Measure **behavioural action vectors** (`NumPy` / `SciPy`) rather than grading text outputs with another LLM.
* **Why:** LLM prose varies on every run; grading an unpredictable LLM with another unpredictable LLM compounds noise and cost. In the March 2026 incident, **AMD proved Claude Code degraded by measuring tool actions** (`files_read_before_edit` dropping `6.6 -> 2.0`), not prose sentiment.
* **Tradeoff:** Pure 1-shot trivia prompts with 0 tool calls produce sparse action vectors.
* **Mitigation:** We supplement action metrics with **Logprob Canaries** (`C5`), `thinking_tokens`, `refusal_flag`, `latency_ms`, and `cost_usd` so even non-tool shifts are captured.

## ADR-03: Strict Inline (`<5ms`) vs. Out-of-Band Async Split
* **Decision:** Run **only** Layer 0 passthrough + Layer 5 Circuit Breaker routing inline on live requests. Run all PII scrubbing, fingerprinting, statistical testing, replays, and bisecting asynchronously out-of-band.
* **Why:** Production teams will never put a monitoring layer in front of customer traffic if it adds 200ms+ latency or can 500 their app.
* **Fail-Open Guarantee:** If Postgres, `SqlAlchemyPolicyLookup`, or `PostgresExchangeSink` fails or times out (`20ms` lookup cap), the proxy still streams the upstream LLM response untouched.

## ADR-04: PostgreSQL 16 (`JSONB`) + Cold Parquet vs. Multi-DB Sprawl
* **Decision:** Use **PostgreSQL 16** as the unified store for relational metadata (`organizations`, `agents`, `usage_ledger`, `audit_logs`) and `JSONB` payloads (`sessions.cassette`, `stack_snapshot`, `fingerprints`, `drift_alarms`).
* **Why:** *"Every part runs on open-source tools and a laptop."* A single Postgres 16 instance gives ACID transactions for billing/spend-guardrails, fast `GIN`/B-tree indexing for Golden Set queries, and zero operational sprawl for VPC self-hosting.
* **Scale Path:** `sessions.expires_at` is indexed and enforced by the **TTL Reaper** (`7 | 30 | 365` days); at multi-million-session scale, cold cassettes archive to compressed **S3/GCS Parquet** while `fingerprints` stay hot in Postgres.

## ADR-05: Python 3.12 (`FastAPI` + `NumPy` + `SciPy` + `APScheduler`)
* **Decision:** Standardize the proxy, ingestion, stats, replay, and control-plane API on **Python 3.12**.
* **Why:** Eliminates FFI serialization boundaries between proxy/DB layers and statistical/ML libraries (`NumPy` vectorized fingerprints, `SciPy` Energy Distance & Mann-Whitney U, `Pydantic v2` strict schemas shared via `meridian-cassette-schema`).

## ADR-06: Dual-Key Security Architecture
* **Decision:** Never persist live request API keys (`Authorization`, `x-api-key`). Store separate, rate-limited background keys in `encrypted_provider_keys` (AES-256-GCM).
* **Why:** Separating live passthrough credentials from background canary/replay credentials prevents lateral blast radius and lets customers enforce hard `max_daily_canary_spend_usd` caps on automated jobs.
