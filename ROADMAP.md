# Meridian - Production Engineering Roadmap & Task Division

> **Goal:** Build a fully functional, scalable, production-grade B2B SaaS (`Free $0 / Pro $99 / Enterprise Custom`) with zero shortcuts and zero merge conflicts.  
> **Active Sole Implementer:** **Vicky (`TheVicky1`)** - Currently building and maintaining the entire stack end-to-end (Core Data/Proxy/Intelligence Engine + Control Plane API, Frontend, Billing, CI Gate & Infra). *(Note: Abhinav has not contributed any code yet; all completed `MRD-V*` and `MRD-A*` work to date is authored and shipped by Vicky.)*  
> **Current Status:** **`MRD-V01` - `MRD-V15` and `MRD-A01` - `MRD-A11` (`#4` - `#14`) are Done & Verified** (`55/55` Python tests passing + `apps/web` lint, typecheck, and Next.js production build passing). Remaining queue: `#15` (`MRD-A12`), `#16` (`MRD-A14`), `#17` (`MRD-A13`).  
> **Core References:** [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [README.md](README.md)

---

## 1. Module Ownership & Architectural Boundaries

Even while Vicky (`TheVicky1`) is implementing the full stack solo, the repository maintains strict directory boundaries so Control Plane, Web, and Infra code never collide with Core Proxy/Worker/DB contracts. All cross-layer communication happens strictly through **PostgreSQL tables** ([ARCHITECTURE.md §4](ARCHITECTURE.md#4-postgresql-schema-core-tables)), **Open Cassette v1.0** (`packages/cassette_schema`), and **REST/Job Contracts** ([ARCHITECTURE.md §5](ARCHITECTURE.md#5-core-api-contracts)).

| Track | Directories | Systems & Layers | Current Implementer |
| :--- | :--- | :--- | :--- |
| **Core Engine** | `infra/db/`<br>`packages/cassette_schema/`<br>`apps/proxy/`<br>`apps/worker/` | **Layer 0** (Proxy, PII Scrubber, Stitcher, Importers, Golden Set)<br>**Layer 1** (Action Fingerprint, Coding-Agent Pack, Rules, Model ID Check)<br>**Layer 2** (Canaries, Noise Floor, Twin-Sample/E-value/FDR, Drift Network)<br>**Layer 3** (Replay Lab, 5-Rung Mock Ladder, Write Guard, Attack Lab)<br>**Layer 4** (Stack Bisect, Counterfactual Blame, Evidence Pack) | **Vicky (`TheVicky1`)** - Done |
| **Control Plane, Web & Infra** | `docker-compose.yml` & `.env.example`<br>`marketing_page/`<br>`apps/api/`<br>`apps/web/`<br>`.github/actions/meridian-gate/` | **Infra & Docker** (Compose, Dockerfiles, Self-host/VPC packaging)<br>**Marketing Page** (Public landing site, interactive clicker demo, *"Enter the Explorer"* redirect to `apps/web` - see [marketing_page/marketing_page.md](marketing_page/marketing_page.md))<br>**Control Plane API** (REST endpoints, KMS/AES-256 Vault API, Stripe Webhooks & Entitlements, Auth/RBAC/SSO, Audit Logs)<br>**Layer 5** (GitHub CI Gate, Migration Cert API, Alerting: Slack/PagerDuty/Linear)<br>**Frontend (`Next.js`)** (Dashboard, 8-Axis Radar Diff, Trajectory Diff, Replay/Attack UI, Public **Model Change Index / Weather Report**) | **Vicky (`TheVicky1`)** - `#4` - `#14` Done (`#15` - `#17` Queued; Abhinav has 0 commits/work to date) |

> **Shared-File Rule:** `packages/cassette_schema` and `infra/db/migrations` are treated as **read-only contracts** by `apps/api` and `apps/web`.

---

## 2. Phase-by-Phase Production Roadmap

### Phase 0: Foundation, Monorepo & Database Contracts
**Objective:** Stand up the monorepo, Dockerized Postgres 16, Open Cassette `v1.0` schema, and CI linting so both engineers can run the full stack locally from Day 1.

#### Vicky - Phase 0 Tasks
* **`[MRD-V01]` Monorepo & Shared Cassette Schema (`packages/cassette_schema/`)**
  * **Refer to:** [ARCHITECTURE.md §3.2](ARCHITECTURE.md#32-ingestion-pii-scrubbing--open-cassette-format-packagescassette_schema)
  * **Deliverables:** Pydantic v2 models + JSON Schema export for `OpenCassetteV1`, `StackSnapshot`, `Step`, `ToolCall`, and `ActionFingerprintVector`. Include OTel GenAI semantic convention field mappings.
  * **Done when:** Unit tests validate sample OpenAI, Anthropic, and Gemini sessions against `OpenCassetteV1`.
* **`[MRD-V02]` PostgreSQL 16 Schema & Migrations (`infra/db/`)**
  * **Refer to:** [ARCHITECTURE.md §4](ARCHITECTURE.md#4-postgresql-schema-core-tables)
  * **Deliverables:** SQL/Alembic migrations for all 10 tables: `organizations`, `agents`, `encrypted_provider_keys`, `sessions`, `fingerprints`, `behaviour_rules`, `drift_alarms`, `replay_jobs`, `usage_ledger`, `audit_logs`, plus indexes and `expires_at` partitioning/reaper support.
  * **Done when:** `alembic upgrade head` runs cleanly on fresh Postgres 16 with seed script for local dev.

#### Abhinav - Phase 0 Tasks
* **`[MRD-A01]` Docker Compose & Service Scaffolding (`docker-compose.yml`, `.env.example`)**
  * **Refer to:** [ARCHITECTURE.md §1, §6](ARCHITECTURE.md#1-confirmed-open-source-tech-stack)
  * **Deliverables:** `docker-compose.yml` orchestrating `postgres:16`, `proxy`, `worker`, `api`, and `web` with healthchecks, hot-reload dev profiles, and production multi-stage Dockerfiles.
  * **Done when:** `docker compose up` boots all 5 services cleanly on a laptop.
* **`[MRD-A02]` Control Plane API & Next.js App Skeleton (`apps/api/`, `apps/web/`)**
  * **Refer to:** [ARCHITECTURE.md §5, §6](ARCHITECTURE.md#5-core-api-contracts)
  * **Deliverables:** FastAPI Control Plane app with `/health`, structured JSON logging, CORS, and Next.js App Router + Tailwind CSS + Recharts + Dark Mode theme setup.
  * **Done when:** Both `api` and `web` pass lint/typecheck and render a dark-mode shell.

---

### Phase 1: Capture & Behaviour Fingerprint Core (Layers 0 & 1)
**Objective:** Achieve the 60-second onboarding loop - 1-line proxy capture, zero-latency SSE streaming, PII scrubbing, Stack Snapshot, and 8-axis Action Fingerprint.

#### Vicky - Phase 1 Tasks
* **`[MRD-V03]` Fail-Open Streaming Proxy (`apps/proxy/`)**
  * **Refer to:** [ARCHITECTURE.md §3.1](ARCHITECTURE.md#31-meridian-proxy-appsproxy) & [PROJECT_CONTEXT.md §3 Layer 0 (A1)](PROJECT_CONTEXT.md#layer-0-flight-recorder-module-a--capture)
  * **Deliverables:** FastAPI + `httpx.AsyncClient` adapters for `/a/{agent_id}/openai/v1/*`, `/anthropic/v1/*`, and `/gemini/v1beta/*`. Support `stream: true` SSE passthrough (`<5ms` p99 overhead), tool-call delta reassembly, prompt-caching token headers, SHA-256 attachment hashing, and strict fail-open error handling. **Never write live `Authorization` keys to disk.**
  * **Done when:** Streaming & non-streaming calls to OpenAI/Anthropic/Gemini succeed even if Postgres is stopped.
* **`[MRD-V04]` Ingestion Pipeline, PII Scrubber & Session Stitcher (`apps/worker/ingestion/`)**
  * **Refer to:** [ARCHITECTURE.md §3.2](ARCHITECTURE.md#32-ingestion-pii-scrubbing--open-cassette-format-packagescassette_schema) & [PROJECT_CONTEXT.md §3 (A2, A3)](PROJECT_CONTEXT.md#layer-0-flight-recorder-module-a--capture)
  * **Deliverables:** Async background consumer that stitches multi-turn/sub-agent calls via `X-Meridian-Session-Id` & W3C `traceparent`, scrubs PII/secrets into consistent session-scoped tokens (`<<EMAIL_1>>`), computes `system_prompt_hash` / `tool_schema_hash`, and saves `OpenCassetteV1` to `sessions`.
  * **Done when:** Multi-turn tool conversations reconstruct into 1 coherent cassette with zero raw PII in DB.
* **`[MRD-V05]` Trace Importers & Golden Set Picker (`apps/worker/ingestion/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (A4, A5)](PROJECT_CONTEXT.md#layer-0-flight-recorder-module-a--capture)
  * **Deliverables:** Importers converting Langfuse, LangSmith, Braintrust, Arize Phoenix, Kitaru, and OTel GenAI traces into `OpenCassetteV1`; clustering algorithm (`is_golden = true`) selecting 20–50 representative sessions.
  * **Done when:** Sample exports from Langfuse/OTel import cleanly and populate `sessions`.
* **`[MRD-V06]` Action Fingerprint, Coding-Agent Pack & Rules Engine (`apps/worker/fingerprint/`)**
  * **Refer to:** [ARCHITECTURE.md §3.3](ARCHITECTURE.md#33-behaviour-fingerprint--rules-engine-appsworkerfingerprint) & [PROJECT_CONTEXT.md §3 Layer 1 (B1–B6)](PROJECT_CONTEXT.md#layer-1-behaviour-fingerprint-module-b--the-core)
  * **Deliverables:** `NumPy` extractor for all action metrics + 8-axis Radar normalization (`File reads per edit`, `Thinking length`, `Tests run before done`, `Checks before write actions`, `Steps per task`, `Cost per task`, `Refusal rate`, `Latency`); declarative rule evaluator (`precedes`, `domain_allowlist`); *AgentRR*-style Auto-Rule Miner; 8-probe Model Identity Check.
  * **Done when:** Every ingested session produces a `fingerprints` row and flags rule violations.

#### Abhinav - Phase 1 Tasks
* **`[MRD-A03]` Agent Registration, Ingestion Tokens & Encrypted BYOK Vault API (`apps/api/`)**
  * **Refer to:** [ARCHITECTURE.md §3.1, §4, §5](ARCHITECTURE.md#5-core-api-contracts) & [PROJECT_CONTEXT.md §5 Step 1–2](PROJECT_CONTEXT.md#5-real-world-operational--system-flow-step-by-step)
  * **Deliverables:** `POST /v1/agents` (generates `agent_id`, hashed `mrd_live_xxx` token, Proxy URL), `POST /v1/agents/{id}/keys` (AES-256-GCM / KMS envelope encryption into `encrypted_provider_keys` + `max_daily_canary_spend_usd`), `POST /v1/imports/{source}` endpoint.
  * **Done when:** Keys are encrypted at rest and never returned in plaintext via any GET endpoint.
* **`[MRD-A04]` Fingerprint & Sessions REST Endpoints (`apps/api/`)**
  * **Refer to:** [ARCHITECTURE.md §5](ARCHITECTURE.md#5-core-api-contracts)
  * **Deliverables:** `GET /v1/agents/{id}/sessions`, `GET /v1/agents/{id}/fingerprint` (returns baseline vs. current 8-axis Radar JSON + rule violations + Golden Set status), `POST /v1/agents/{id}/rules` (approve/create rules).
  * **Done when:** OpenAPI docs (`/docs`) serve typed schemas consumed by `apps/web`.
* **`[MRD-A05]` 60-Second Onboarding, Flight Recorder & Radar Dashboard (`apps/web/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (B4), §4.7](PROJECT_CONTEXT.md#layer-1-behaviour-fingerprint-module-b--the-core)
  * **Deliverables:** Onboarding wizard (copy-paste 1-line `BASE_URL` + live verification ping), Session Timeline viewer (prompts, thinking tokens, tool calls, cost, latency), **8-Axis Recharts Radar Chart**, Behaviour Rules manager, dark mode, keyboard shortcuts, mobile responsiveness.
  * **Done when:** A new user sees their live session and green Radar heartbeat within 60s of sending a proxied request.

---

### Phase 2: 24/7 Drift Alarm & Statistical Engine (Layer 2)
**Objective:** Catch silent provider changes within 60 minutes with `<1%` false-alarm rate, power the cross-customer Drift Network, and ship the public Weather Report.

#### Vicky - Phase 2 Tasks
* **`[MRD-V07]` Noise Floor Calibrator & APScheduler Canaries (`apps/worker/drift/`)**
  * **Refer to:** [ARCHITECTURE.md §3.4](ARCHITECTURE.md#34-canary--statistical-drift-engine-appsworkerdrift) & [PROJECT_CONTEXT.md §3 Layer 2 (C1, C2, C5, C6)](PROJECT_CONTEXT.md#layer-2-drift-alarm-module-c--always-on-247-watchdog)
  * **Deliverables:** `APScheduler` job runner that checks `usage_ledger` against `max_daily_canary_spend_usd`, decrypts BYOK key in memory, runs hourly 1-token **Logprob Canaries**, runs **Golden Set Workload Canaries** (using cassette mocks), runs **Noise Floor Calibration** ($N=5$ self-runs), and supports **Provider Route Compare** (Anthropic API vs. Bedrock vs. Vertex vs. OpenRouter).
  * **Done when:** Canary runs abort cleanly if daily spend cap is hit and store calibrated baseline variance.
* **`[MRD-V08]` Twin-Sample, E-Value Sentinel & BH-FDR Statistical Engine (`apps/worker/drift/`)**
  * **Refer to:** [ARCHITECTURE.md §3.4](ARCHITECTURE.md#34-canary--statistical-drift-engine-appsworkerdrift) & [PROJECT_CONTEXT.md §3 (C3, C4)](PROJECT_CONTEXT.md#layer-2-drift-alarm-module-c--always-on-247-watchdog)
  * **Deliverables:** `SciPy`/`NumPy` implementation of multivariate **Energy Distance + 1,000-iteration Permutation Test**, **sequential e-value process** ($E_t = \prod e_i$) with baseline reset on confirmation, and **Benjamini-Hochberg FDR** control across the 8+ axes. Writes `drift_alarms` (`info | warning | critical`).
  * **Done when:** Simulated `thinking_effort: high → medium` shift triggers a `critical` alarm (`>95%` confidence) while same-model noise produces `<1%` false alarms.
* **`[MRD-V09]` Deprecation Radar, Breaking-Change Watcher & Drift Network (`apps/worker/drift/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (C8, C9, C10)](PROJECT_CONTEXT.md#layer-2-drift-alarm-module-c--always-on-247-watchdog)
  * **Deliverables:** Provider model retirement registry flagging affected `agents`, breaking-change probe (e.g., rejected `temperature` / silent model redirect), and anonymized numeric delta publisher to the **Drift Network** aggregator.
  * **Done when:** Global Drift Network flags a systemic shift when $\ge K$ independent orgs drift on the same model/window.

#### Abhinav - Phase 2 Tasks
* **`[MRD-A06]` Alerting Pipeline: Slack, PagerDuty, Linear/Jira & Webhooks (`apps/api/integrations/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (C7), §4.7](PROJECT_CONTEXT.md#layer-2-drift-alarm-module-c--always-on-247-watchdog)
  * **Deliverables:** Event dispatcher triggered on new `drift_alarms` rows, formatting plain-English evidence summaries + deep links to the alarm page for Slack Block Kit, PagerDuty Events v2, Linear/Jira issue creation, Email, and signed HMAC webhooks.
  * **Done when:** A `critical` alarm delivers a formatted Slack & webhook payload within 5 seconds.
* **`[MRD-A07]` Drift Alarm UI & Public "AI Behaviour Weather Report / Model Change Index" (`apps/web/`, `apps/api/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §6 PLG, §8](PROJECT_CONTEXT.md#technical-implementation-of-monetization) & [ARCHITECTURE.md §5](ARCHITECTURE.md#5-core-api-contracts)
  * **Deliverables:** `GET /v1/public/weather` endpoint + public `/weather` page displaying hourly/weekly Claude, GPT, and Gemini behavioural trends + *"Check if your agent is affected →"* signup CTA; authenticated Alarm Timeline + Deprecation Radar UI.
  * **Done when:** `/weather` loads without auth and renders live/seeded provider stability charts.

---

### Phase 3: Replay Lab, Attack Lab & Root Cause Engine (Layers 3 & 4)
**Objective:** Enable safe pre-flight testing (`0%` live write-tool risk), prompt-injection security audits, and automated Stack Bisect root-cause attribution.

#### Vicky - Phase 3 Tasks
* **`[MRD-V10]` Replay Engine, Write-Safety Guard & 5-Rung Mock Ladder (`apps/worker/replay/`)**
  * **Refer to:** [ARCHITECTURE.md §3.5](ARCHITECTURE.md#35-replay-lab-attack-lab--stack-bisect-appsworkerreplay) & [PROJECT_CONTEXT.md §3 Layer 3 (D1–D10)](PROJECT_CONTEXT.md#layer-3-replay-lab-module-d--attack-lab-module-e)
  * **Deliverables:** `Step-Locked` and `Free-Run` replay runners; **Write-Safety Guard** blocking all mutating tools by default; **5-Rung Mock Ladder** (`Exact 1.0 → Normalized 0.9 → Nearest 0.75 → Constrained State Sim 0.5 → Stop 0.0`) with **Stateful Mock Overlay** and visible **Fidelity Score**; $N$-repeat **$\text{Pass}^k$** scorer; Cost/Latency Forecast; What-If Grid (`Model × Prompt × Effort × Temp`).
  * **Done when:** Replaying a refund session against a new model never calls live `issue_refund`, outputs `pass_k_rate`, `avg_fidelity_score`, and `first_divergence_step`.
* **`[MRD-V11]` Attack Lab (`apps/worker/replay/`)**
  * **Refer to:** [ARCHITECTURE.md §3.5](ARCHITECTURE.md#35-replay-lab-attack-lab--stack-bisect-appsworkerreplay) & [PROJECT_CONTEXT.md §3 (E1–E5)](PROJECT_CONTEXT.md#layer-3-replay-lab-module-d--attack-lab-module-e)
  * **Deliverables:** **Injection Splice** (splices *AgentDojo* + adaptive payloads into recorded tool outputs), **Tool & MCP Poisoning** mutator, **Refusal Balance** scorer (`hijack_success_rate` vs. `over_refusal_rate`), and **Security Drift** comparison across model versions.
  * **Done when:** Running `mode='attack_splice'` produces a measurable hijack & over-refusal report on real sessions.
* **`[MRD-V12]` Root Cause Engine: Stack Bisect, Counterfactual Blame & Evidence Pack (`apps/worker/root_cause/`)**
  * **Refer to:** [ARCHITECTURE.md §3.5](ARCHITECTURE.md#35-replay-lab-attack-lab--stack-bisect-appsworkerreplay) & [PROJECT_CONTEXT.md §3 Layer 4 (F1–F6)](PROJECT_CONTEXT.md#layer-4-root-cause--evidence-module-f)
  * **Deliverables:** **First-Bad-Date** binary search; **Stack Bisect** sweeping `[reasoning_effort, model_id, system_prompt, provider_route]` to output percentage cause attribution (e.g., `effort 91% | model 5% | prompt 2% | tools 2%`); **Counterfactual Blame** per step; signed JSON/PDF **Evidence Pack** + Plain-English Report generator.
  * **Done when:** March 2026 incident simulation outputs `effort` as primary cause and generates a downloadable Evidence Pack.

#### Abhinav - Phase 3 Tasks
* **`[MRD-A08]` Replay, Attack & Bisect REST Endpoints + Metering (`apps/api/`)**
  * **Refer to:** [ARCHITECTURE.md §5](ARCHITECTURE.md#5-core-api-contracts)
  * **Deliverables:** `POST /v1/agents/{id}/replays`, `GET /v1/replays/{job_id}`, `POST /v1/agents/{id}/bisect`, `GET /v1/alarms/{id}/evidence-pack` (PDF/JSON download). Enforces `monthly_replay_limit` via `usage_ledger`.
  * **Done when:** Jobs queue cleanly, respect plan limits, and stream progress status to the UI.
* **`[MRD-A09]` Replay Lab, Semantic Trajectory Diff & Evidence Viewer UI (`apps/web/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (D6, F5, F6)](PROJECT_CONTEXT.md#layer-3-replay-lab-module-d--attack-lab-module-e)
  * **Deliverables:** Replay Lab launcher (Model/Prompt/Effort/Temp selector, Repeat $N$, Write-Safety badge), **Semantic Trajectory Diff** side-by-side step viewer (highlighting `first_divergence_step`, Fidelity Score badge, and $\text{Pass}^k$), Attack Lab report view, and **Stack Bisect** attribution bar + 1-click Evidence Pack export.
  * **Done when:** Engineers can visually inspect the exact divergent step and export the Evidence Pack in 1 click.

---

### Phase 4: Ship Gate, Auto-Protection & SaaS Monetization (Layer 5 + Billing)
**Objective:** Close the production loop with automated Circuit Breaker failover, GitHub CI Gating, EU AI Act Compliance Trails, and Stripe `$0 / $99 / Custom` billing.

#### Vicky - Phase 4 Tasks
* **`[MRD-V13]` Proxy Circuit Breaker, Shadow Rollout & TTL Reaper (`apps/proxy/`, `apps/worker/`)**
  * **Refer to:** [ARCHITECTURE.md §3.1, §4](ARCHITECTURE.md#31-meridian-proxy-appsproxy) & [PROJECT_CONTEXT.md §3 Layer 5 (G3, G4)](PROJECT_CONTEXT.md#layer-5-ship-gate--auto-protection-module-g)
  * **Deliverables:** Inline proxy support for `circuit_breaker_state == 'TRIPPED'` auto-rewriting to `fallback_route`, deterministic `canary_rollout_pct` traffic splitting with auto-rollback on drift, and background **Storage TTL Reaper** deleting expired `sessions` per `organizations.retention_days` (`7 | 30 | 365`).
  * **Done when:** Tripping the breaker switches live proxy traffic to backup route with zero downtime.
* **`[MRD-V14]` Migration Certificate Scorer & OTel Exporter (`apps/worker/root_cause/`, `apps/worker/ingestion/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (G1), §4.7](PROJECT_CONTEXT.md#layer-5-ship-gate--auto-protection-module-g)
  * **Deliverables:** Automated Go/No-Go evaluator aggregating Behaviour Drift, Attack Safety, Cost Delta, and Latency Delta into a `MigrationCertificate`; OpenTelemetry span exporter for Datadog/Grafana compatibility.
  * **Done when:** `Model A → Model B` evaluation outputs a deterministic `GO` or `NO-GO` verdict with evidence.

#### Abhinav - Phase 4 Tasks
* **`[MRD-A10]` Stripe Billing, Entitlements & Auth/RBAC/SSO (`apps/api/billing/`, `apps/api/auth/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §6](PROJECT_CONTEXT.md#6-business-model-updated-pricing--entitlements) & [ARCHITECTURE.md §4](ARCHITECTURE.md#4-postgresql-schema-core-tables)
  * **Deliverables:** Stripe Checkout + Portal + signed `POST /v1/billing/webhook` syncing `free ($0)` / `pro ($99)` / `enterprise (Custom)`; middleware enforcing `max_agents`, `canaries_enabled`, `attack_lab_enabled`, `circuit_breaker_enabled`; Auth + RBAC (`Viewer`, `Engineer`, `Security Admin`) + SAML/OIDC SSO hook + immutable `audit_logs` writer (**EU AI Act G5**).
  * **Done when:** Upgrading/downgrading in Stripe test mode immediately updates entitlements and logs changes to `audit_logs`.
* **`[MRD-A11]` Statistical CI Gate GitHub Action (`.github/actions/meridian-gate/`, `apps/api/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (G2)](PROJECT_CONTEXT.md#layer-5-ship-gate--auto-protection-module-g) & [ARCHITECTURE.md §5](ARCHITECTURE.md#5-core-api-contracts)
  * **Deliverables:** `POST /v1/ci/gate` endpoint + reusable GitHub Action (`action.yml`) that runs Golden Set replay on PRs, posts the 8-axis Radar Diff & $\text{Pass}^k$ summary as a PR comment, and fails only on statistically significant regressions (`422`).
  * **Done when:** A test PR with a degraded prompt is blocked automatically with a formatted Meridian report comment.
* **`[MRD-A12]` Billing, Migration Certificate & Compliance UI (`apps/web/`)**
  * **Refer to:** [PROJECT_CONTEXT.md §3 (G1, G5), §6](PROJECT_CONTEXT.md#layer-5-ship-gate--auto-protection-module-g)
  * **Deliverables:** Pricing/Upgrade flow (`$0 / $99 / Custom`), Migration Certificate Go/No-Go printable view, Circuit Breaker policy editor, and immutable Compliance Audit Trail viewer.
  * **Done when:** Users can upgrade, configure failover routes, and export compliance logs from the UI.

---

### Phase 5: Production Hardening, Load Testing & Launch
**Objective:** Verify `<5ms` proxy overhead, validate the March 2026 live incident demo end-to-end, and onboard early design partners.

* **`[MRD-V15]` (Vicky):** Proxy load test (`locust`/`k6` proving `<5ms` p99 streaming overhead & fail-open under DB outage), statistical false-positive benchmark (`<1%` over 100 simulated null runs), and reproducible **March 2026 `thinking_effort: high → medium` Demo Agent** script.
* **`[MRD-A13]` (Abhinav):** End-to-end Playwright smoke suite across Onboarding → Radar → Canary Alarm → Replay → Evidence Pack, VPC/Self-Host Docker deployment guide, and **15–20 customer interviews + 3 design partner** onboarding instrumentation.
* **`[MRD-A14]` (Abhinav):** **Public Marketing Landing Page (`marketing_page/`):** Standalone high-craft landing site (cream/black/highlight-yellow brand palette, ECG drift motif, problem/evidence strip, 6-layer overview, `$0/$99/Custom` pricing, interactive `thinking_effort` clicker demo preview, and prominent **`Enter the Explorer`** CTA redirecting to `apps/web`). Refer to [marketing_page/marketing_page.md](marketing_page/marketing_page.md).

---

## 3. GitHub Issues & Branching Workflow

Use this exact convention when creating GitHub Issues and linking them back into this file:

1. **Branch Naming:**
   * Vicky: `feat/vicky/MRD-V03-streaming-proxy`
   * Abhinav: `feat/abhinav/MRD-A05-radar-dashboard`
2. **PR Rule:** Target `main` via Pull Request; CI checks must pass before merge (matching `main` branch protection).
3. **Linked GitHub Issues Tracker** *(Update this table as you open issues on GitHub)*:

| Task ID | Implementer | GitHub Issue `#` | Status | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `MRD-V01` – `MRD-V02` | Vicky (`TheVicky1`) | *Core* | `Done` | Phase 0: Cassette schema, Postgres 16 migrations & seed verified live |
| `MRD-A01` – `MRD-A02` | Vicky (`TheVicky1`) | `#4`, `#5` | `Done` | Phase 0: Docker Compose, `.env.example`, Dockerfiles, `apps/api` & `apps/web` shells |
| `MRD-V03` – `MRD-V06` | Vicky (`TheVicky1`) | *Core* | `Done` | Phase 1: Fail-open proxy, PII/stitcher, importers, Golden Set, Fingerprint & Rules |
| `MRD-A03` | Vicky (`TheVicky1`) | `#6` | `Done` | Phase 1: Agent registration, ingestion tokens, AES-256-GCM BYOK Vault API & trace importer endpoint |
| `MRD-A04` | Vicky (`TheVicky1`) | `#7` | `Done` | Phase 1: Sessions, 8-axis fingerprint & behaviour rules REST API |
| `MRD-A05` | Vicky (`TheVicky1`) | `#8` | `Done` | Phase 1: 60-Second Onboarding, Flight Recorder & 8-Axis Radar Dashboard |
| `MRD-V07` – `MRD-V09` | Vicky (`TheVicky1`) | *Core* | `Done` | Phase 2: Noise Floor, Canaries, Twin-Sample/E-value/BH-FDR, Watchers & Drift Network |
| `MRD-A06` | Vicky (`TheVicky1`) | `#9` | `Done` | Phase 2: Alerting pipeline (Slack, PagerDuty v2, Linear/Jira, HMAC webhooks & canary trigger) |
| `MRD-A07` | Vicky (`TheVicky1`) | `#10` | `Done` | Phase 2: Drift Alarm UI & Public AI Behaviour Weather Report (`/weather`) |
| `MRD-V10` – `MRD-V12` | Vicky (`TheVicky1`) | *Core* | `Done` | Phase 3: 5-Rung Mock Ladder, Write Guard, Replay Lab, Attack Lab, Stack Bisect & Evidence Pack |
| `MRD-A08` | Vicky (`TheVicky1`) | `#11` | `Done` | Phase 3: Replay Lab, Attack Lab, Stack Bisect & signed Evidence Pack REST API |
| `MRD-A09` | Vicky (`TheVicky1`) | `#12` | `Done` | Phase 3: Replay Lab, Semantic Trajectory Diff, Attack Lab & Evidence Viewer UI |
| `MRD-V13` – `MRD-V14` | Vicky (`TheVicky1`) | *Core* | `Done` | Phase 4: DB Policy Lookup, TTL Reaper, Migration Cert Scorer & OTel Exporter |
| `MRD-A10` | Vicky (`TheVicky1`) | `#13` | `Done` | Phase 4: Stripe billing (`$0/$99/Custom`), entitlements, RBAC/SSO & EU AI Act `audit_logs` |
| `MRD-A11` | Vicky (`TheVicky1`) | `#14` | `Done` | Phase 4: Statistical CI Gate GitHub Action (`.github/actions/meridian-gate/`) & Circuit Breaker API |
| `MRD-A12` | Vicky (`TheVicky1`) | `#15` | `Done` | Phase 4: Billing, Migration Certificate, Circuit Breaker Policy & Compliance UI (`/billing`) |
| `MRD-A14` | Vicky (`TheVicky1`) | `#16` | `Open (Queued)` | Phase 5: Public Marketing Landing Page (`marketing_page/`) & `Enter the Explorer` |
| `MRD-V15` / `MRD-A13` | Vicky (`TheVicky1`) | `#17` | `In Progress` (`V15 Done`, `A13 Open`) | Phase 5: Proxy perf & March 2026 demo Done; E2E Playwright & launch Open |

---

## 4. Production Hardening & Resolved Bottlenecks

During forensic audits across `apps/proxy`, `apps/worker`, `apps/api`, and `apps/web`, the following production bottlenecks and security risks were identified and fixed:

1. **SSRF Protection on Alert Webhooks (`apps/api/alerts_dispatcher.py`, `routes/alerts.py`):**
   * *Bottleneck:* User-supplied `target_url` values were accepted without scheme or IP validation, creating a Server-Side Request Forgery (SSRF) risk against cloud metadata (`169.254.169.254`) or internal services.
   * *Fix:* Added `validate_webhook_url()` rejecting non-HTTP(S) schemes, `localhost` / `.local` / `.internal` hostnames, and private/loopback/link-local/multicast IPs (`422 Unprocessable Entity`).
2. **Per-Channel Alert Failure Isolation (`apps/api/alerts_dispatcher.py`):**
   * *Bottleneck:* An unreachable or timed-out customer webhook raised an unhandled `httpx.HTTPError`, aborting subsequent notifications in the same dispatch loop.
   * *Fix:* Isolated `httpx.HTTPError` per channel so one failing webhook returns `delivered: false` with error details while Slack, PagerDuty, and healthy channels still succeed.
3. **Frontend-to-API Trace Importer Contract Alignment (`apps/web/src/lib/api.ts`, `OnboardingWizard.tsx`):**
   * *Bottleneck:* `OnboardingWizard` originally sent `{ agent_id, traces: [...] }`, which would fail with `422` against `ImportTraceRequest` (`extra="forbid"`, expecting `{ agent_id, payload }`).
   * *Fix:* Aligned `importTrace()` and `OnboardingWizard` to the exact `POST /v1/imports/{source}` schema.
4. **Plan Entitlements, Spend Caps & RBAC (`apps/api/routes/*.py`, `auth.py`, `billing.py`):**
   * *Enforcement:* Free-tier orgs receive `402` on >1 agent, 24/7 alerting, replays, and CI Gate; Pro orgs receive `403` on Enterprise-only `attack_splice`; daily `max_daily_canary_spend_usd` returns `429` before spending; `Viewer` role receives `403` on mutating endpoints; Stripe webhooks require `Stripe-Signature` HMAC verification and log to immutable `audit_logs`.
5. **Fail-Open Proxy & `<5ms` Latency (`apps/proxy/`):**
   * *Guarantee:* Layer 5 routing (`SqlAlchemyPolicyLookup`) uses a TTL cache and fails open on DB/sink errors so upstream LLM responses always stream untouched.
