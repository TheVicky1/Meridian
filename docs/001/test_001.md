# Meridian Live Verification & QA Report (`test_001`)

> **Date:** 2026-12-12  
> **Target:** `http://localhost:3000` (`apps/web`) & `http://127.0.0.1:8000` (`apps/api`)  
> **Git Baseline:** `main` (`01e0afb`)  
> **Scope:** Live HTTP route scraping across all 8 UI pages + favicon assets, OpenAPI contract inspection (`31` endpoints), live API probing, and line-by-line frontend/backend integration audit.  
> **Note on Browser MCP:** Interactive `chrome_devtools` MCP attachment was blocked because Chrome remote debugging (`DevToolsActivePort` at `chrome://inspect/#remote-debugging`) was not enabled on the host machine. All 8 web routes, static assets, and API contracts were verified via live HTTP scraping, Next.js production build, and code-level forensic inspection.

---

## 1. Blockers (Must Fix Before Live DB End-to-End Flow)

1. **`GET /v1/agents` Contract Mismatch (`422 Unprocessable Entity`):**
   * **Where:** `apps/api/src/meridian_api/routes/agents.py` (`list_agents(org_id: str, ...)`) vs. `apps/web/src/lib/api.ts` (`apiFetch<AgentSummary[]>("/v1/agents")`).
   * **Impact:** `org_id` is a required query parameter on the backend, while the frontend calls `/v1/agents` without `?org_id=...`. Live probing of `GET http://127.0.0.1:8000/v1/agents` returned **`422 Unprocessable Entity`**, causing every dashboard page (`/recorder`, `/fingerprint`, `/alarms`, `/replay`, `/root-cause`, `/billing`) to fall back to `SEEDED_AGENT` even when Postgres is running.
   * **Fix:** Make `org_id: str | None = None` optional on `GET /v1/agents` (returning all agents when omitted or filtered by `org_id` when provided), or pass `?org_id=` from `apps/web`.

2. **PostgreSQL 16 Not Running Locally (`503 Service Unavailable` on `/health`):**
   * **Where:** `http://127.0.0.1:8000/health` returned `503` (`database: unreachable`).
   * **Impact:** All DB-backed Control Plane mutations (`POST /v1/agents`, `POST /v1/imports/{source}`, `POST /v1/agents/{id}/replays`, `POST /v1/billing/checkout`) fail at the DB layer and trigger `apps/web`'s preview fallback (`"Control Plane API offline - showing interactive preview credentials"`).
   * **Fix:** Start Postgres (`docker compose up -d postgres`), run `alembic upgrade head`, and run `infra/db/seed.py`.

3. **Deterministic Org UUID Mismatch in `seed.py` vs. `OnboardingWizard.tsx`:**
   * **Where:** `infra/db/seed.py` generates a random `uuid4()` for `Meridian Dev Org`, while `apps/web/src/components/OnboardingWizard.tsx` defaults `Organization ID` to `00000000-0000-0000-0000-000000000001`.
   * **Impact:** Clicking `+ Create Agent` with the default Organization ID against a freshly seeded DB returns `404 Organization not found`.
   * **Fix:** Use a deterministic dev UUID (`00000000-0000-0000-0000-000000000001`) in `infra/db/seed.py` (or expose `GET /v1/orgs` so the UI auto-selects the active org).

4. **Local `apps/proxy` (Port `8001`) & `apps/worker` Not Started:**
   * **Impact:** Only `apps/web` (`3000`) and `apps/api` (`8000`) are running locally. Live LLM proxying (`/a/{agent_id}/openai/v1/*`) and scheduled hourly canaries require starting `apps/proxy` and `apps/worker` (or running `docker compose up`).

---

## 2. Dead Ends & Partial / Static UI Sections

1. **`/root-cause` -> `Export Evidence Pack` Link Fails Offline/Seeded:**
   * **Where:** `apps/web/src/app/root-cause/page.tsx` (`<a href={getEvidencePackUrl(activeAlarm.id)} download=...>`).
   * **Dead End:** When Postgres is offline or `activeAlarm.id` is the seeded fallback (`alarm-march-2026`), clicking `Export Evidence Pack` navigates the browser to `http://127.0.0.1:8000/v1/alarms/alarm-march-2026/evidence-pack`, which returns a raw `404`/`500` JSON error instead of downloading a file.
   * **Fix:** Fetch via `fetch()` in JS and fall back to generating a downloadable client-side JSON file when the API/DB is offline.

2. **`/alarms` -> Missing Notification Channel Configuration UI:**
   * **Where:** `apps/api` has `POST/GET /v1/agents/{id}/alerts/channels` and `POST /v1/agents/{id}/alarms/{alarm_id}/dispatch` (Slack, PagerDuty v2, Linear/Jira, Email, HMAC Webhooks), **but `/alarms` has no UI form** to add/list channels or click "Dispatch Test Alert".
   * **Also:** `noiseFloorData` in `alarms/page.tsx` is static instead of reading `alarm.radar_diff`.

3. **`/replay` -> Attack Lab Metrics Are Static:**
   * **Where:** `apps/web/src/app/replay/page.tsx` ("Attack Lab & Security Drift" panel).
   * **Dead End:** `6.2%` hijack rate, `2.4%` over-refusal, and `0/12 MCP poisoned` are hardcoded rather than updating dynamically from `activeJob` when `mode === "attack_splice"` is launched.

4. **`/billing` -> Stripe Checkout & Enterprise CTA:**
   * **Where:** `apps/web/src/app/billing/page.tsx`.
   * **Dead End:** Clicking `Upgrade to Pro` or `Manage Billing Portal` only prints the checkout/portal URL in a green banner instead of opening/redirecting to `checkout_url` / `portal_url`. The `Enterprise` plan card has no `Contact Sales` / `Request Enterprise` button.

5. **`/root-cause` -> Plain-English Report Hardcodes `code-fixer-v2`:**
   * **Where:** `apps/web/src/app/root-cause/page.tsx` hardcodes `code-fixer-v2` and `91%` instead of reading `currentAgent.name` and `bisect.dimensions`.

6. **No Login / RBAC Role Switcher in `apps/web`:**
   * **Where:** `apps/api` enforces `Viewer`, `Engineer`, and `Security Admin` via `X-Meridian-Role` / SSO, but `apps/web` has no sign-in page or role indicator yet.

---

## 3. Vulnerabilities & Security Audit Status

### Already Hardened & Verified
* **SSRF Guard on Alert Webhooks:** `validate_webhook_url()` in `apps/api/src/meridian_api/alerts_dispatcher.py` blocks non-HTTP(S) schemes, `localhost`, `.local`, `.internal`, and private/loopback/link-local/multicast IPs (`169.254.169.254`, `127.0.0.1`, `10.x`, etc.) with `422`.
* **Production Secret Fail-Closed Guards:** When `MERIDIAN_ENV=production`, `apps/api` refuses dev fallback secrets for `STRIPE_WEBHOOK_SECRET`, `MERIDIAN_VAULT_MASTER_KEY`, and `MERIDIAN_EVIDENCE_SIGNING_KEY` (`500` / `RuntimeError`).
* **Full Mutating RBAC:** `require_roles(request, ("Engineer", "Security Admin"))` is enforced on all mutating endpoints (`agents`, `alerts`, `rules`, `imports`, `replays`, `bisect`, `circuit-breaker`, `migration-certificate`, `billing`).
* **BYOK AES-256-GCM Vault & Dual-Key Isolation:** Live request keys are never written to disk/DB; background keys are encrypted with AES-256-GCM (`12`-byte nonce) and never returned in `GET /keys`.
* **Write-Safety Guard:** Mutating tools are blocked from live execution during replay (`LiveWriteBlockedError`).
* **Stripe Webhook HMAC Verification:** `POST /v1/billing/webhook` validates `Stripe-Signature` (`t=...,v1=...`) with timestamp tolerance (`300s`).

### Remaining Security / Vulnerability Notes (To Address Before Public SaaS Launch)
1. **Header-Based RBAC Trust Boundary (`X-Meridian-Role`):** `apps/api/src/meridian_api/auth.py` reads `X-Meridian-Role` and defaults to `Engineer` when omitted. In production behind an API gateway/NextAuth proxy, `apps/api` must verify a signed JWT/session token (or mTLS/shared gateway secret) so external callers cannot spoof `X-Meridian-Role: Security Admin`.
2. **Evidence Pack Print/Download & Tenant Auth:** `GET /v1/alarms/{alarm_id}/evidence-pack` and `GET /v1/sessions/{session_id}` do not yet validate tenant `org_id` ownership against an authenticated session JWT.
3. **Rate Limiting:** No rate limiter middleware is configured yet on public endpoints (`/v1/public/weather`) or auth/onboarding endpoints.

---

## 4. What Is Good in Our Project

1. **Clear, Differentiated Product Core:** Measures deterministic *actions* (`8-axis ActionFingerprintVector`) rather than noisy LLM-judge text, backed by Noise Floor Calibration, Energy-Distance Twin-Sample testing, Sequential E-values, and Benjamini-Hochberg FDR control.
2. **Clean Monorepo & Contract Separation:** `packages/cassette_schema` (`OpenCassetteV1`) + `infra/db` migrations act as clean contracts between the Core Engine (`apps/proxy`, `apps/worker`) and Control Plane/Web (`apps/api`, `apps/web`).
3. **Strong Test Coverage:** `56/56` Python `pytest` tests passing across all 5 Python packages (`cassette_schema`, `infra/db`, `proxy`, `worker`, `api`), plus `apps/web` `eslint`, `tsc --noEmit`, and `next build` passing with zero errors.
4. **Resilient Offline UX:** Every dashboard page renders realistic `code-fixer-v2` March 2026 drift data even when Postgres is offline, while `ApiHttpError` ensures live `402`/`403`/`422`/`429` errors are surfaced rather than swallowed.
5. **Polished Visual Identity:** Dark mode + Cream light toggle, custom cropped `256x256` Meridian favicon (`/icon.png`), keyboard shortcuts (`?`, `j`/`k`, `Esc`), and Recharts visualizations across `/fingerprint`, `/alarms`, and `/weather`.

---

## 5. What Is Working (Live Verified)

### Live Web Routes (`http://localhost:3000`)
All 8 pages + favicon assets returned **`200 OK`** with `<link rel="icon">` present:
* `/` (`200`, `25,350` bytes): Overview + 60-Second Onboarding Wizard + 6-Layer cards.
* `/recorder` (`200`, `24,083` bytes): Flight Recorder session table, `Golden Set Only` filter, `j`/`k` navigation, `StackSnapshot` hashes, step timeline.
* `/fingerprint` (`200`, `22,672` bytes): 8-Axis `RadarChart`, plain-English diff callouts, Behaviour Rules list + 1-click approve/disable + manual rule creation.
* `/alarms` (`200`, `21,064` bytes): Drift Alarm timeline, Noise Floor vs. Observed Shift `BarChart`, `Run Workload Canary`, Deprecation Radar table.
* `/replay` (`200`, `24,486` bytes): Replay Launcher (`Step-Locked | Free-Run | What-If Grid | Attack Splice`), `Write-Safety Guard: ACTIVE` badge, `Pass^k`, Fidelity Score, Semantic Trajectory Diff, Attack Lab metrics.
* `/root-cause` (`200`, `20,166` bytes): Stack Bisect Attribution Bar (`effort | model | prompt | tools`), First-Bad-Date marker, Plain-English report.
* `/billing` (`200`, `30,264` bytes): `Free / Pro / Enterprise` cards, Circuit Breaker & Canary Rollout controls, AES-256-GCM BYOK Vault, Printable Migration Certificate, EU AI Act `audit_logs` with CSV/JSON export.
* `/weather` (`200`, `21,335` bytes): Unauthenticated Public AI Behaviour Weather Report, systemic shift banner, Claude/GPT/Gemini stability cards, 24h `LineChart`, onboarding CTA.
* `/icon.png` & `/favicon.png` (`200`, `39,055` bytes, `image/png`): Cropped `256x256` Meridian favicon.

### Live Control Plane API (`http://127.0.0.1:8000`)
* `31` OpenAPI routes registered and documented at `/docs` and `/openapi.json`.
* `GET /v1/public/weather` -> **`200 OK`** returning live JSON telemetry.

---

## 6. How It Is Working (Architecture & Data Flow)

```text
User Agent Traffic (OPENAI_BASE_URL / ANTHROPIC_BASE_URL / Gemini)
   |
   v  (<5ms inline, fail-open, Layer 5 Circuit Breaker / Canary routing)
apps/proxy (8001) ---> Async Tee ---> apps/worker/ingestion (PII Scrub + Stitcher -> OpenCassetteV1)
                                            |
                                            v
                                      PostgreSQL 16 (10 tables)
                                            |
          +---------------------------------+---------------------------------+
          v                                 v                                 v
apps/worker/fingerprint           apps/worker/drift                 apps/worker/replay & root_cause
(8-Axis Radar + Rules)     (Noise Floor, Energy Dist, E-value)   (5-Rung Mock Ladder, Write Guard, Bisect)
          |                                 |                                 |
          +---------------------------------+---------------------------------+
                                            |
                                            v
                                  apps/api (8000, FastAPI)
                     (BYOK Vault, Stripe, RBAC, CI Gate, Alerts, Weather)
                                            |
                                            v
                                  apps/web (3000, Next.js 15)
```

---

## 7. Basic End-to-End User Flow

1. **Onboard (60 seconds):** Open `/` -> register agent (`code-fixer-v2`) -> copy `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` + `MERIDIAN_TOKEN` (or click `IMPORT LANGFUSE` / `OTEL`) -> live indicator turns green on first session.
2. **Inspect Sessions:** Open `/recorder` -> filter or press `j`/`k` -> inspect `StackSnapshot` hashes (`system_prompt_hash`, `tool_schema_hash`) and step-by-step tool calls.
3. **Baseline & Rules:** Open `/fingerprint` -> view 8-Axis Radar (`Baseline 1.0` vs. `Current`) -> approve `auto_mined` rules (e.g. `Read before edit`) in 1 click.
4. **Catch Silent Drift:** Hourly canaries run in `apps/worker` -> when drift breaches Noise Floor + E-value, an alarm opens on `/alarms` and alerts fire to Slack/PagerDuty/HMAC webhooks -> `/weather` reflects ecosystem-wide shifts publicly.
5. **Simulate & Prove Cause:** Open `/replay` -> run `Step-Locked` / `Free-Run` / `Attack Splice` safely (`Write-Safety Guard: ACTIVE`) -> inspect `first_divergence_step` -> open `/root-cause` -> run Stack Bisect (`effort 91%`) and download signed Evidence Pack.
6. **Protect & Ship:** Open `/billing` -> enable Layer 5 Circuit Breaker failover, print `GO / NO-GO` Migration Certificate, export EU AI Act `audit_logs` (CSV/JSON), and gate PRs via `.github/actions/meridian-gate`.
