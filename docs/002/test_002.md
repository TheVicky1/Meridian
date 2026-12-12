# Meridian Live Verification & QA Report (`test_002`)

> **Date:** 2026-12-12  
> **Target Environments:** `http://localhost:3000` (`apps/web`), `http://127.0.0.1:8000` (`apps/api`), and in-process `apps/proxy` (`meridian_proxy.app:create_app`)  
> **Git Baseline:** `main` (`9e3f7cb`, post-Case-Study `001` & `docs/docs.md`)  
> **Scope:** Exhaustive verification pass covering OpenAPI (`32` routes) vs. `apps/web/src/lib/api.ts` (`29` `apiFetch` calls) contract parity, live HTTP failure-mode probing against `apps/api`, `apps/proxy` health verification, `56`-test baseline `pytest` execution, and line-by-line interactive handler, state-synchronization, error-boundary, and WCAG contrast inspection across all `8` Next.js pages and `2` shared shell/onboarding components.  
> **Browser Automation Note:** Interactive `chrome_devtools` MCP attachment remained blocked on the host machine because Chrome remote debugging (`DevToolsActivePort` at `C:\Users\Vicky Patel\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`) was not enabled, and Playwright was not installed in `.venv` or `node_modules`. Every runtime route, handler, CSS token, and API contract was therefore verified via live HTTP probing, FastAPI `TestClient`, static AST/regex scanning, and line-by-line source inspection.

---

## 1. Executive Summary of Cycle `002` Findings

While Case Study `001` resolved major contract mismatches (`GET /v1/agents` optional `org_id`, deterministic `seed.py` UUIDs, offline Evidence Pack downloads, Alert Channels UI, Billing CTAs, and the RBAC switcher), Cycle `002` uncovered **deeper reliability, error-surfacing, multi-agent state-sync, and light-mode accessibility defects**:

* **`2` Backend & Runtime Blockers (`B1`-`B2`):**
  * `B1`: Unhandled `sqlalchemy.exc.OperationalError` across DB-backed routes caused `apps/api` to return raw plain-text `HTTP 500 Internal Server Error` instead of structured JSON `503 Service Unavailable` when PostgreSQL was unreachable; `FastAPI` `version` was also stale (`0.1.0` instead of `1.0.0`).
  * `B2`: Host Docker Desktop Linux engine pipe (`npipe:////./pipe/dockerDesktopLinuxEngine`) was not running, leaving PostgreSQL 16 offline on port `5432` (`/health` -> `503`).
* **`6` UI/UX Dead Ends, Unhandled Rejections & WCAG Contrast Bugs (`U1`-`U6`):**
  * `U1`: `/fingerprint` (`handleRuleToggle`, `handleCreateRule`) had no `try / catch`, causing unhandled promise rejections on `403`/`503` responses.
  * `U2`: `OnboardingWizard.tsx` (`handleCreate`, `handleQuickImport`) caught all errors indiscriminately, masking `4xx` RBAC/plan/validation rejections behind fake demo credentials and falsely incrementing `sessionCount`.
  * `U3`: `AppShell.tsx` lacked `usePathname()` active-route highlighting, reset `Dark`/`Cream` theme on page reload, and displayed a stale `v0.1` badge.
  * `U4`: `globals.css` used `#f5e614` (`--accent`) directly as foreground text/icon color in `html.light` (Cream mode) on `#ffffff` / `#f5f4ef` backgrounds (~`1.25:1` contrast ratio, failing WCAG AA `4.5:1`).
  * `U5`: `/billing` did not re-sync `cbEnabled`, `cbState`, and `canaryPct` when switching agents via the dropdown, and had no UI trigger for `POST /v1/agents/{agent_id}/migration-certificate`.
  * `U6`: `/recorder` kept displaying the previously selected session detail when search filtering returned `0` matches and lacked loading/cancellation state on `getSessionDetail`.

---

## 2. Blockers & Backend Runtime Bottlenecks (Detailed Trace)

### `B1` - Unhandled SQLAlchemy `OperationalError` Returns Raw `HTTP 500` Plain Text
* **Component:** `apps/api/src/meridian_api/app.py` (`create_app`)
* **Observed Reproduction:**
  1. Probe `GET http://127.0.0.1:8000/health` while PostgreSQL 16 is stopped:
     * **Actual:** `HTTP 503` -> `{"status":"degraded","service":"meridian-api","database":"unreachable"}`
  2. Probe `GET http://127.0.0.1:8000/v1/agents` under the exact same offline DB condition:
     * **Actual:** `HTTP 500 Internal Server Error` (raw plain text, non-JSON body).
* **Root Cause:** `check_db_health()` in `apps/api/src/meridian_api/db.py` catches exceptions explicitly for `/health`, but all route modules (`agents.py`, `sessions.py`, `fingerprints.py`, `alerts.py`, `replays.py`, `billing.py`, `ci_gate.py`, `imports.py`) execute `engine.connect()` / `engine.begin()` directly without a global `OperationalError` handler.
* **Impact:**
  * `apiFetch()` in `apps/web/src/lib/api.ts` receives an unstructured `500` text payload instead of structured `503` JSON.
  * Monitoring/health probes and external API clients cannot distinguish an unexpected application crash (`500`) from a transient database outage (`503`).
* **Secondary Metadata Drift:** `FastAPI(..., version="0.1.0")` in `app.py` lagged behind the repository's `v1.0` tag.

### `B2` - PostgreSQL 16 Docker Service Not Running Locally
* **Component:** Host environment (`docker ps -a --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"`)
* **Observed Output:**
  * `failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine; check if the path is correct and if the daemon is running`
* **Impact:**
  * Live DB persistence (`POST /v1/agents`, `POST /v1/imports/{source}`, `POST /v1/agents/{id}/replays`, `POST /v1/billing/checkout`, `POST /v1/agents/{id}/keys`) cannot commit rows until Docker Desktop + `docker compose up -d postgres` + Alembic migrations + `seed.py` are started.
  * `apps/web` remains inspectable via seeded preview fallbacks, and `apps/api` unit/integration tests verify DB behavior via `sqlite+pysqlite` test engines.

---

## 3. UI/UX Dead Ends, Unhandled Rejections & Contrast Bugs (Detailed Trace)

### `U1` - `/fingerprint` Unhandled Promise Rejections on Rule Mutations
* **File:** `apps/web/src/app/fingerprint/page.tsx` (`handleRuleToggle`, `handleCreateRule`, lines `94`-`108` prior to fix)
* **Failure Mechanism:**
  * `handleRuleToggle` awaited `updateRuleStatus(selectedAgentId, rule.id, nextStatus)` with no `try / catch`.
  * `handleCreateRule` awaited `createAgentRule(selectedAgentId, ...)` with no `try / catch`.
* **Reproduction Scenario:**
  1. Switch sidebar RBAC role to `Viewer`.
  2. Navigate to `/fingerprint` and click **Approve**, **Disable**, or submit **+ Add Rule**.
  3. `apps/api` enforces `require_roles(request, ("Engineer", "Security Admin"))` and returns `403 Forbidden`.
  4. `apiFetch()` throws `ApiHttpError(403, ...)`, which becomes an **unhandled promise rejection** with zero UI error banner.

### `U2` - `OnboardingWizard.tsx` Masks `4xx` Errors Behind Fake Offline Fallback
* **File:** `apps/web/src/components/OnboardingWizard.tsx` (`handleCreate`, `handleQuickImport`, lines `48`-`94` prior to fix)
* **Failure Mechanism:**
  * `handleCreate` wrapped `createAgent(...)` in a bare `catch { ... }` block that unconditionally populated `created` with `demoId` (`00000000-0000-0000-0000-00000000c0de`), `mrd_live_demo_9f8a7b6c5d4e3f2a`, and `"Control Plane API offline - showing interactive preview credentials."`.
  * `handleQuickImport` wrapped `importTrace(...)` in a bare `catch { setSessionCount((prev) => Math.max(1, prev + 1)); }`.
* **Loophole:** When `apps/api` IS online and rejects a request with `403` (`Viewer` role), `402` (Free plan `1`-agent limit reached), `404` (invalid `org_id`), or `422` (validation error), the UI **lied** to the user by pretending the API was offline and displaying working-looking demo credentials or incrementing `sessionCount`.

### `U3` - `AppShell.tsx` Missing Active Nav Highlight, Unpersisted Theme & Stale `v0.1` Badge
* **File:** `apps/web/src/components/AppShell.tsx` (lines `32`-`148` prior to fix)
* **Gaps Found:**
  1. `NAV_ITEMS` rendered `<Link>` elements without checking `usePathname()`, so users had no visual indicator in the sidebar showing which page was active.
  2. `lightMode` state initialized to `false` on every mount and never wrote to `localStorage`, so toggling **Cream** mode reset back to Dark mode on reload.
  3. Sidebar brand badge displayed `v0.1` instead of `v1.0`.

### `U4` - `globals.css` WCAG AA Contrast Failure in Cream (`html.light`) Mode
* **Files:** `apps/web/src/app/globals.css` + `8` TSX files (`OnboardingWizard.tsx`, `alarms/page.tsx`, `billing/page.tsx`, `fingerprint/page.tsx`, `recorder/page.tsx`, `replay/page.tsx`, `root-cause/page.tsx`, `weather/page.tsx`)
* **Gaps Found:**
  * `--accent: #f5e614` (bright yellow) provides high contrast on `#0a0a0a` / `#111111` dark surfaces, and high contrast when used as a button background with `text-black`.
  * However, `19` foreground text/icon usages (`style={{ color: "var(--accent)" }}`) rendered yellow `#f5e614` directly on `#ffffff` (`--surface`) and `#f5f4ef` (`--bg`) in Cream mode, yielding a contrast ratio of roughly `1.25:1` (far below WCAG AA `4.5:1`).

### `U5` - `/billing` Stale Circuit Breaker State & Missing Issue Certificate Action
* **File:** `apps/web/src/app/billing/page.tsx` + `apps/web/src/lib/api.ts`
* **Gaps Found:**
  1. `cbEnabled`, `cbState`, and `canaryPct` were set only once inside the initial `listAgents()` `useEffect` (`res.agents[0]`), so selecting a different agent in the dropdown updated `entitlements`, `cert`, `auditLogs`, and `keys` **without** updating the Circuit Breaker form controls.
  2. `apps/api` exposes both `GET` and `POST /v1/agents/{agent_id}/migration-certificate` (`apps/api/src/meridian_api/routes/ci_gate.py`), but `apps/web/src/lib/api.ts` only implemented `getMigrationCertificate()` and `/billing` provided no button to issue/refresh a certificate.

### `U6` - `/recorder` Missing Loading, Cancellation & Empty-Filter Detail State
* **File:** `apps/web/src/app/recorder/page.tsx` (lines `62`-`68`, `223`-`230` prior to fix)
* **Gaps Found:**
  * When a user typed a search query in `query` that matched `0` sessions (`filtered.length === 0`), the right-hand detail pane continued displaying the previously selected `detail` cassette instead of showing an empty-state notice.
  * `getSessionDetail(selectedId)` had no loading indicator, error handling, or stale-effect cancellation guard (`active` flag).

---

## 4. OpenAPI (`32` Routes) vs. `apps/web/src/lib/api.ts` (`29` Calls) Contract Parity Audit

Live `GET http://127.0.0.1:8000/openapi.json` inspection confirmed `32` registered endpoint paths, all accounted for by either `apps/web`, CI/webhooks, or SSO flows:

| Method(s) | OpenAPI Path | Consumer / Status |
| :--- | :--- | :--- |
| `GET` | `/health` | Infrastructure / Docker healthcheck (`503` when DB offline, `200` when connected) |
| `GET, POST` | `/v1/agents` | `apps/web` (`listAgents`, `createAgent`) |
| `GET` | `/v1/agents/{agent_id}` | Control Plane API / CLI |
| `GET` | `/v1/agents/{agent_id}/sessions` | `apps/web` (`listSessions`, `OnboardingWizard` polling) |
| `GET` | `/v1/sessions/{session_id}` | `apps/web` (`getSessionDetail`) |
| `GET` | `/v1/agents/{agent_id}/fingerprint` | `apps/web` (`getAgentFingerprint`) |
| `GET, POST` | `/v1/agents/{agent_id}/rules` | `apps/web` (`listAgentRules`, `createAgentRule`) |
| `PATCH` | `/v1/agents/{agent_id}/rules/{rule_id}` | `apps/web` (`updateRuleStatus`) |
| `GET` | `/v1/agents/{agent_id}/alarms` | `apps/web` (`listAgentAlarms`) |
| `PATCH` | `/v1/agents/{agent_id}/alarms/{alarm_id}` | `apps/web` (`updateAlarmStatus`) |
| `POST` | `/v1/agents/{agent_id}/alarms/{alarm_id}/dispatch` | `apps/web` (`dispatchAlarm`) |
| `GET, POST` | `/v1/agents/{agent_id}/alerts/channels` | `apps/web` (`listAlertChannels`, `createAlertChannel`) |
| `POST` | `/v1/agents/{agent_id}/canary/run` | `apps/web` (`triggerCanaryRun`) |
| `GET` | `/v1/agents/{agent_id}/deprecations` | `apps/web` (`getAgentDeprecations`) |
| `GET` | `/v1/alarms/{alarm_id}/evidence-pack` | `apps/web` (`downloadEvidencePack`) |
| `GET, POST` | `/v1/agents/{agent_id}/replays` | `apps/web` (`listAgentReplays`, `createReplayJob`) |
| `GET` | `/v1/replays/{job_id}` | `apps/web` (`getReplayJob`) |
| `POST` | `/v1/agents/{agent_id}/bisect` | `apps/web` (`triggerStackBisect`) |
| `POST` | `/v1/imports/{source}` | `apps/web` (`importTrace`) |
| `GET` | `/v1/orgs` | Control Plane org discovery |
| `GET` | `/v1/orgs/{org_id}/entitlements` | `apps/web` (`getOrgEntitlements`) |
| `GET` | `/v1/orgs/{org_id}/audit-logs` | `apps/web` (`listAuditLogs`) |
| `POST` | `/v1/billing/checkout` | `apps/web` (`createBillingCheckout`) |
| `POST` | `/v1/billing/portal` | `apps/web` (`createBillingPortal`) |
| `POST` | `/v1/billing/webhook` | Stripe signed webhook (`Stripe-Signature` HMAC) |
| `GET, POST` | `/v1/agents/{agent_id}/keys` | `apps/web` (`listProviderKeys`, `upsertProviderKey`) |
| `GET, POST` | `/v1/agents/{agent_id}/migration-certificate` | `apps/web` (`getMigrationCertificate`; `POST` was missing in `api.ts` -> flagged as `U5`) |
| `POST` | `/v1/agents/{agent_id}/circuit-breaker` | `apps/web` (`updateCircuitBreaker`) |
| `POST` | `/v1/ci/gate` | GitHub Action (`.github/actions/meridian-gate/`) |
| `GET` | `/v1/public/weather` | `apps/web` (`getPublicWeather` on `/weather`) |
| `GET` | `/v1/auth/sso/metadata` | Enterprise SAML/OIDC metadata |
| `POST` | `/v1/auth/sso/callback` | Enterprise SAML/OIDC callback |

---

## 5. Interactive Page Handler Inventory (`apps/web/src/`)

Static scan of all `apps/web/src/**/*.tsx` confirmed every form and action handler:

* `OnboardingWizard.tsx`: `onSubmit={handleCreate}`, `onClick={() => handleQuickImport(src)}`, copy buttons (`handleCopy`).
* `AppShell.tsx`: mobile drawer toggle, theme toggle (`lightMode`), keyboard shortcut modal (`?`, `Esc`), RBAC role selector (`setCurrentRole`).
* `recorder/page.tsx`: `goldenOnly` toggle, session list selection, `j`/`k` keyboard navigation, search filter (`query`).
* `fingerprint/page.tsx`: `onSubmit={handleCreateRule}`, `Approve` / `Disable` (`handleRuleToggle`).
* `alarms/page.tsx`: `handleTriggerCanary`, `onSubmit={handleAddChannel}`, `handleDispatch`, `handleStatusChange` (`acknowledged` / `resolved`).
* `replay/page.tsx`: `onSubmit={handleLaunch}` (`step_locked`, `free_run`, `what_if_grid`, `attack_splice`), history job selector.
* `root-cause/page.tsx`: `handleRunBisect`, `handleExportEvidence`.
* `billing/page.tsx`: `onSubmit={handleSaveKey}`, `handleSaveBreaker` (save & reset), `window.print()`, `handleExportAudit` (`csv` / `json`), Stripe checkout/portal & Contact Sales.
* `weather/page.tsx`: read-only public stability dashboard + CTA to `/`.

---

## 6. Baseline Passing Verification Before Cycle `002` Fixes

* **Python `pytest`:** `56 passed in 8.05s` across `packages/cassette_schema/tests`, `infra/db/tests`, `apps/proxy/tests`, `apps/worker/tests`, and `apps/api/tests`.
* **Layer 0 Proxy (`apps/proxy`):** In-process `TestClient` verified `GET /health` -> `200 {"status": "ok", "service": "meridian-proxy"}`.
* **Next.js (`http://localhost:3000`):** `/` returned `200 OK` with `<html lang="en" class="dark">`.
