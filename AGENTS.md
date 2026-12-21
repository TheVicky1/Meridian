# AGENTS.md - Meridian Engineering & Context Guide

> **For any AI coding agent or engineer working in this repository:** Read this file first. It contains the non-negotiable invariants, exact architecture, ownership boundaries, current implementation state, and testing commands for **Meridian**.

---

## 1. What Meridian Is (Core Identity)

* **One-Line Pitch:** *"The black box recorder and statistical smoke detector for AI agents."* (`detect · replay · prove`)
* **Repository:** `https://github.com/TheVicky1/Meridian`
* **Core Thesis:** Words vary every LLM run; **actions don't**. Meridian fingerprints *what agents do* (tool call sequence, read-before-write ratio, files read before editing, thinking length, refusals, cost, latency) and uses calibrated statistics to catch silent provider drift or prompt/harness regressions before users notice.
* **Key Docs (Always Consult Before Coding):**
  * [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) - Product vision, 6-layer / 7-module spec (`A1–G5`), historical incidents, business model, pitch.
  * [ARCHITECTURE.md](ARCHITECTURE.md) - Tech stack, inline vs. out-of-band topology, Open Cassette `v1.0`, PostgreSQL 16 DDL, API contracts.
  * [ROADMAP.md](ROADMAP.md) - Merge-conflict-free 2-person task breakdown (`MRD-V01..V15`, `MRD-A01..A14`) and status tracker.
  * [marketing_page/marketing_page.md](marketing_page/marketing_page.md) - Standalone public landing page spec (`Enter the Explorer` → `apps/web`).

---

## 2. Non-Negotiable Architectural & Security Invariants

Never violate these rules when adding or modifying code:

1. **Layers vs. Agents (Mental Model):**
   * Meridian is **NOT** a swarm of AI agents. Its **Layers (`0–5`)** / **Modules (`A–G`)** are deterministic software, proxy routing, and statistical engines (`NumPy` / `SciPy`).
   * **"1 Agent"** in pricing/DB means **1 monitored customer AI agent** (an `agents` row).
2. **Inline (`<5ms`, Fail-Open) vs. Out-of-Band (Async):**
   * **ONLY** `apps/proxy` (Layer 0 passthrough + Layer 5 Circuit Breaker / Canary routing) runs inline on live customer requests.
   * **NEVER** run fingerprinting, statistical tests, replays, or bisecting synchronously on the live proxy path.
   * **Fail-Open Guarantee:** If Postgres, the async tee `ExchangeSink`, or `PolicyLookup` fails or times out, the proxy **must still stream/return the upstream LLM response** untouched.
3. **Dual-Key Security Model:**
   * **Live Traffic Keys:** `Authorization`, `x-api-key`, and `x-goog-api-key` headers are read in memory and forwarded over TLS. **NEVER write live request API keys to disk, database, or logs.**
   * **Background Keys (BYOK Vault):** Hourly Canaries, Replay Lab, Attack Lab, and Stack Bisect use `encrypted_provider_keys` (AES-256-GCM / KMS envelope-encrypted), decrypted only inside worker memory and gated by `usage_ledger` against `agents.max_daily_canary_spend_usd`.
4. **Write-Safety Guard:**
   * Mutating tools (`ToolCall.is_mutating == True`, inferred or explicit) are **strictly blocked from live execution during replay** (`apps/worker/replay/`). They must resolve through the **5-Rung Mock Ladder** (`Exact 1.0 → Normalized 0.9 → Nearest 0.75 → Constrained State Sim 0.5 → Stop 0.0`).
5. **Statistical Rigor (No Flaky Thresholds):**
   * Drift alarms require exceeding calibrated **Noise Floor** variance + **Twin-Sample Permutation / Energy-Distance** test + **sequential E-value** process + **Benjamini-Hochberg FDR** control.
6. **Pricing & Entitlements (Locked):**
   * **Free:** `\$0/mo` (`1` agent, `7` days retention, `0` replays)
   * **Pro:** `\$99/mo` (`5` agents, `30` days retention, `500` replays/mo, 24/7 Drift Alarm, Replay Lab, Migration Certificates)
   * **Enterprise:** `Custom` (unlimited agents, `365` days retention, Attack Lab, Statistical CI Gate, Circuit Breaker & Canary Rollout, Self-Host/VPC, EU AI Act `audit_logs`, Drift Network, SSO/RBAC)
   * **Migration Audit:** `\$5,000 – \$15,000` one-off service.
7. **Documentation Naming Rule:**
   * `README.md` exists **only** at the repository root. Never create sub-`README.md` files inside subdirectories (e.g., `marketing_page/` uses `marketing_page/marketing_page.md`).

---

## 3. Architectural Directory Split (Implemented Solo by Vicky)

Respect directory boundaries at all times (`packages/cassette_schema` and `infra/db/migrations` are treated as **read-only contracts** by `apps/api` and `apps/web`). Note: Vicky (`TheVicky1`) is currently implementing both tracks; Abhinav has not contributed any code yet.

| Track | Directories | Responsibility & Current Implementer |
| :--- | :--- | :--- |
| **Core Engine** | `infra/db/`<br>`packages/cassette_schema/`<br>`apps/proxy/`<br>`apps/worker/` | **Vicky (`TheVicky1`) - Done:** Database DDL/migrations/seed, Open Cassette `v1.0` & OTel schema, Layer 0 Proxy, PII Scrubber, Session Stitcher, Trace Importers, Golden Set Picker, Layer 1 Fingerprint/Rules, Layer 2 Canaries & Drift Stats, Layer 3 Replay & Attack Lab, Layer 4 Stack Bisect & Evidence Pack, Layer 5 Proxy Circuit Breaker. |
| **Control Plane, Web & Infra** | `docker-compose.yml` & `.env.example`<br>`marketing_page/`<br>`apps/api/`<br>`apps/web/`<br>`.github/actions/meridian-gate/` | **Vicky (`TheVicky1`) - `#4` - `#14` Done (`#15` - `#17` Queued):** Docker/VPC packaging, Public Marketing Landing Page (`Enter the Explorer`), Control Plane REST API, AES-256-GCM BYOK Vault, Stripe `$0/$99/Custom` billing & entitlements, Auth/RBAC/SSO, `audit_logs`, SSRF-hardened Slack/PagerDuty/Linear/Webhook alerts, GitHub CI Gate Action, Next.js Dashboard & Public Weather Report (`/weather`). |

---

## 4. Current Implementation State (Grounded Truth)

### Already Built & Verified (`55/55` pytest passing + `apps/web` lint/typecheck/build passing)
* **Phase 0 (`MRD-V01`, `MRD-V02`) - Done & Live-Verified on Postgres 16:**
  * `packages/cassette_schema/`: `OpenCassetteV1`, `StackSnapshot`, `Step`, `ToolCall`, `Radar8Axis`, `ActionFingerprintVector`, OTel GenAI mappers, 5-model JSON Schema exporter.
  * `infra/db/`: Alembic migrations for all 10 Postgres 16 tables + idempotent `seed.py` (`Meridian Dev Org`, `code-fixer-v2`, 10 cassettes & fingerprints).
* **Phase 1 (`MRD-V03` - `MRD-V06`) - Done & Verified:**
  * `apps/proxy/`: FastAPI + `httpx` HTTP/2 fail-open proxy (`/a/{agent_id}/openai/v1/*`, `/anthropic/v1/*`, `/gemini/v1beta/*`), SSE delta reassembly, attachment hashing, Layer 5 `resolve_route` Circuit Breaker & Canary Rollout hook.
  * `apps/worker/ingestion/`: `SessionPiiScrubber`, `stitch_exchanges_to_cassette`, `import_trace` (Langfuse, LangSmith, Braintrust, Phoenix, Kitaru, OTel), `select_golden_set`.
  * `apps/worker/fingerprint/`: `extract_fingerprint` (Coding-Agent Pack + action metrics), `compute_radar_8_axis` (`NumPy`), `evaluate_rules`, `mine_auto_rules`, `score_model_identity` (all 8 probes).
* **Phase 2 (`MRD-V07` - `MRD-V09`) - Done & Verified:**
  * `apps/worker/drift/`: `calibrate_noise_floor`, `twin_sample_permutation_test` (`SciPy` Energy Distance), `EValueSentinel`, `benjamini_hochberg_fdr`, `detect_drift`, `SpendGuard`, `run_logprob_canary`, `run_workload_canary`, `compare_provider_routes`, `APScheduler` factory, `scan_deprecations`, `check_breaking_changes`, `DriftNetworkAggregator`.
* **Phase 3 (`MRD-V10` - `MRD-V12`) - Done & Verified:**
  * `apps/worker/replay/`: `MockLadder` (5 rungs + `StatefulMockOverlay` + `LiveWriteBlockedError` Write-Safety Guard), `run_step_locked_replay`, `run_free_run_replay`, `run_repeat_pass_k`, `run_what_if_grid`, `run_injection_splice` (Attack Lab + MCP poisoning + Refusal Balance), `compute_security_drift`.
  * `apps/worker/root_cause/`: `find_first_bad_date`, `run_stack_bisect`, `compute_counterfactual_blame`, `generate_evidence_pack` (HMAC-SHA256 signed).
* **Phase 4 & 5 (`MRD-V13` - `MRD-V15`) - Done & Verified:**
  * `apps/proxy/db_policy.py`: `SqlAlchemyPolicyLookup` with TTL cache + fail-open routing.
  * `apps/worker/ingestion/`: `purge_expired_sessions` (TTL Reaper), `export_cassette_as_otel_spans` (OTLP exporter).
  * `apps/worker/root_cause/migration.py`: `evaluate_migration_certificate` (`GO | NO-GO`).
  * `apps/worker/demo_march_2026.py` & `apps/proxy/tests/test_performance.py`: Reproducible March 2026 incident demo + `<5ms` proxy overhead benchmark.
* **Control Plane, Web, Billing & CI Gate (`MRD-A01` - `MRD-A11`, Issues `#4` - `#14`, Implemented by Vicky) - Done:**
  * `docker-compose.yml`, `.env.example`, multi-stage Dockerfiles (`infra/db`, `apps/proxy`, `apps/worker`, `apps/api`, `apps/web`).
  * `apps/api/`: FastAPI Control Plane (`/health`, AES-256-GCM BYOK Vault, agent registration + `mrd_live_` tokens, sessions/fingerprints/rules REST APIs, SSRF-hardened Slack/PagerDuty/HMAC webhook alerting, on-demand canary trigger, `/v1/public/weather`, `/v1/agents/{id}/deprecations`, replay/bisect/signed evidence-pack APIs, Stripe `$0/$99/Custom` billing webhooks, RBAC/SSO, EU AI Act `audit_logs`, and `POST /v1/ci/gate` + `/v1/agents/{id}/circuit-breaker`).
  * `apps/web/`: Next.js 15 App Router "Explorer" dashboard in the landing page theme (icon rail + list → detail panes): `/` Home, `/sessions`, `/behaviour` (Fingerprint · Rules), `/alarms` (Alarms · Monitors; alarm tabs Overview · Cause · Timeline), `/replay` (Replays · Attack lab), `/protect` (Breakers · Certificates), `/settings` (General, Members & roles, Provider keys, Notifications, Plan & usage, Audit log), `/agents/new`, public `/weather`. Keys: `⌘K` search, `j`/`k` move, `e` acknowledge, `/` search. Old routes (`/recorder`, `/fingerprint`, `/root-cause`, `/billing`) redirect.
  * `.github/actions/meridian-gate/`: Reusable Statistical CI Gate GitHub Action posting PR comments and failing (`422`) only on statistically significant regressions.

### Remaining Roadmap (Assigned to `TheVicky1`)
* **Core Engine:** All core roadmap tasks (`MRD-V01` - `MRD-V15`) are implemented and tested.
* **Remaining Queue (`#15` - `#17`):** `MRD-A12` (Compliance/Billing/Circuit-Breaker UI), `MRD-A14` (`marketing_page/`), `MRD-A13` (E2E Playwright & launch).

---

## 5. Local Environment, Commands & Engineering Standards

### Python Environment & Running Tests (Windows PowerShell)
A virtual environment lives at `.venv/` (Python 3.12). Always run tests via `python -m pytest` from the repo root so all editable packages and `infra` resolve cleanly:

```powershell
# Install/refresh editable packages
.\.venv\Scripts\python.exe -m pip install -e "packages/cassette_schema[dev]" -e "infra/db" -e "apps/proxy[dev]" -e "apps/worker[dev]"

# Run the entire Python test suite
.\.venv\Scripts\python.exe -m pytest packages/cassette_schema/tests infra/db/tests apps/proxy/tests apps/worker/tests -v
```

### Alembic & Seed Commands (PostgreSQL 16)
```powershell
$env:DATABASE_URL="postgresql+psycopg://meridian:meridian@localhost:5432/meridian"
.\.venv\Scripts\python.exe -m alembic -c infra/db/alembic.ini upgrade head
.\.venv\Scripts\python.exe infra/db/seed.py
```

### Coding & Git Standards
* **Python:** Python 3.12 type annotations (`from __future__ import annotations`), Pydantic v2 (`ConfigDict`), NumPy safe division (`np.divide(..., where=...)` to avoid `RuntimeWarning`), small single-purpose functions, no duplicate logic.
* **Testing:** Every new module must include `pytest` unit/integration tests using `httpx.MockTransport` or deterministic fixtures (never depend on live paid LLM APIs in unit tests).
* **Git:** Work on feature branches (`feat/<owner>/<MRD-ID>-<slug>`) when possible and keep `ROADMAP.md`'s Linked GitHub Issues Tracker updated as tasks move to `Done`.
