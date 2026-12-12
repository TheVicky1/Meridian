# Meridian Case Study & Engineering Analysis (`analysis_001`)

> **Case Study ID:** `001`  
> **Companion Documents:** [test_001.md](test_001.md) (Audit & Findings) · [result_001.md](result_001.md) (Fixes & Verification)  
> **Git Baseline:** `main` (`93798a0` / `ef6c240`)  
> **Scope:** End-to-end forensic verification of Meridian (`apps/web` on `http://localhost:3000` and `apps/api` on `http://127.0.0.1:8000`) from initial live probing through root-cause analysis, full-stack remediation, and regression verification.

---

## 1. Executive Summary of Case Study `001`

Following the completion of Meridian's Core Engine (`MRD-V01` - `MRD-V15`), Control Plane REST APIs, Next.js Dashboard, Stripe Billing, Statistical CI Gate (`MRD-A01` - `MRD-A12`), and browser favicon polish, we executed a rigorous live verification pass (`test_001`). The goal was to test every page, API endpoint, interactive control, and fallback path as a real production user would, identify every blocker, dead end, static UI placeholder, and security/contract mismatch, and resolve all of them in `result_001`.

**Outcome:**
* **4 Blockers** identified -> **3 code-level blockers fixed** (`GET /v1/agents` `422`, `seed.py` deterministic UUIDs, `GET /v1/orgs`), and **1 host-environment dependency** documented (Docker Desktop daemon needed to boot local Postgres 16).
* **6 Dead Ends / Static UI Gaps** identified -> **6/6 fixed** across `/alarms`, `/replay`, `/root-cause`, `/billing`, and the global `AppShell` sidebar.
* **Verification:** `56/56` Python `pytest` tests passing, `apps/web` `eslint`, `tsc --noEmit`, and `next build` (`12` routes) passing, and all GitHub Actions CI checks green.

---

## 2. Detailed Root-Cause & Remediation Analysis

### 2.1 Blocker 1: `GET /v1/agents` Returned `422 Unprocessable Entity`

* **What `test_001` Found:**
  Probing `GET http://127.0.0.1:8000/v1/agents` returned HTTP `422 Unprocessable Entity`.
* **Root Cause:**
  In `apps/api/src/meridian_api/routes/agents.py`, `list_agents(org_id: str, request: Request)` declared `org_id` as a required query parameter. However, `apps/web/src/lib/api.ts` called `apiFetch<AgentSummary[]>("/v1/agents")` without `?org_id=...` across `/recorder`, `/fingerprint`, `/alarms`, `/replay`, `/root-cause`, and `/billing`. Because every page hit `422`, the frontend silently fell back to `SEEDED_AGENT` even when the API server was live.
* **How We Fixed It (`result_001`):**
  1. Updated `list_agents(request: Request, org_id: str | None = None)` in `apps/api/src/meridian_api/routes/agents.py` so `org_id` is optional. When omitted, it returns all monitored agents ordered by `created_at DESC`; when provided, it filters `WHERE org_id = ...`.
  2. Added regression test coverage in `apps/api/tests/test_agents_and_vault.py` calling `GET /v1/agents` with no `org_id` query parameter and asserting `200 OK`.

### 2.2 Blocker 2: Organization UUID Mismatch Between `seed.py` and `OnboardingWizard.tsx`

* **What `test_001` Found:**
  `infra/db/seed.py` generated a random `uuid4()` for `Meridian Dev Org`, while `apps/web/src/components/OnboardingWizard.tsx` defaulted `Organization ID` to `00000000-0000-0000-0000-000000000001`.
* **Root Cause:**
  On a freshly seeded local database, clicking `+ Create Agent` with the pre-filled Organization ID would fail with `404 Organization not found` unless the developer manually queried Postgres for the random UUID.
* **How We Fixed It (`result_001`):**
  1. Updated `infra/db/seed.py` to use deterministic development UUIDs (`00000000-0000-0000-0000-000000000001` for `Meridian Dev Org` and `00000000-0000-0000-0000-00000000c0de` for `code-fixer-v2`), matching `apps/web/src/lib/api.ts` (`SEEDED_AGENT`) and `OnboardingWizard.tsx`.
  2. Added `GET /v1/orgs` in `apps/api/src/meridian_api/routes/billing.py` so the frontend can list and discover organizations dynamically.

### 2.3 Blocker 3: Local Postgres 16 & Docker Desktop Host State

* **What `test_001` Found:**
  `GET http://127.0.0.1:8000/health` returned `503 Service Unavailable` (`database: unreachable`).
* **Root Cause:**
  Attempting `docker compose up -d postgres` failed because the Docker Desktop Linux engine named pipe (`npipe:////./pipe/dockerDesktopLinuxEngine`) was not running on the Windows host, and the local Windows Postgres service on port `5432` did not have the `meridian` user/password configured.
* **How We Handled It (`result_001`):**
  Kept `ApiConfig.database_url` defaulting to PostgreSQL 16 (production parity), ensured every UI page degrades gracefully to deterministic seeded preview data on network/DB unavailability while surfacing real `402`/`403`/`422`/`429` HTTP errors via `ApiHttpError`, and documented the exact `docker compose up -d postgres` + `alembic upgrade head` + `seed.py` startup sequence.

### 2.4 Dead End 1: `/root-cause` `Export Evidence Pack` Link Failed Offline/Seeded

* **What `test_001` Found:**
  Clicking `Export Evidence Pack` on `/root-cause` navigated the browser directly to `GET /v1/alarms/alarm-march-2026/evidence-pack`, returning a raw `404`/`500` JSON error page when Postgres was offline or inspecting seeded data.
* **Root Cause:**
  `apps/web/src/app/root-cause/page.tsx` used a plain HTML `<a href={getEvidencePackUrl(activeAlarm.id)} download>` link, which bypasses JavaScript error handling and fallback logic.
* **How We Fixed It (`result_001`):**
  1. Implemented `downloadEvidencePack(alarm, agentName)` in `apps/web/src/lib/api.ts` to `fetch()` the signed Evidence Pack from `/v1/alarms/{id}/evidence-pack` when live, and seamlessly fall back to constructing a complete `meridian.evidence_pack.v1` JSON Blob on the client when offline or viewing seeded alarms.
  2. Replaced the `<a>` tag in `apps/web/src/app/root-cause/page.tsx` with a `<button>` calling `handleExportEvidence()` and displaying confirmation feedback.

### 2.5 Dead End 2: `/root-cause` Plain-English Report Was Hardcoded

* **What `test_001` Found:**
  The Plain-English Provider Evidence Report hardcoded `code-fixer-v2` and `91%` regardless of the selected agent or Stack Bisect output.
* **How We Fixed It (`result_001`):**
  Updated `apps/web/src/app/root-cause/page.tsx` to dynamically compute `activeAgent.name`, `activeAlarm.confidence_pct`, `activeAlarm.radar_diff.summary`, `bisect.primary_cause`, and the top `bisect.dimensions` blame percentage (`topPct`).

### 2.6 Dead End 3: `/alarms` Lacked Notification Channel Config & Dynamic Noise Floor

* **What `test_001` Found:**
  `apps/api` exposed `POST/GET /v1/agents/{id}/alerts/channels` and `POST /v1/agents/{id}/alarms/{alarm_id}/dispatch`, but `/alarms` had no UI to configure Slack/PagerDuty/Webhooks or dispatch an alert, and its Noise Floor chart used static numbers.
* **How We Fixed It (`result_001`):**
  1. Added `AlertChannel`, `listAlertChannels()`, `createAlertChannel()`, and `dispatchAlarm()` to `apps/web/src/lib/api.ts`.
  2. Added the **Alert Notification Channels (SSRF-Protected)** form (`Slack`, `PagerDuty v2`, `Linear`, `Jira`, `Email`, `HMAC Webhook`) and per-alarm **Dispatch Alert** button to `apps/web/src/app/alarms/page.tsx`.
  3. Updated `noiseFloorData` via `useMemo` to derive chart values from `alarms[0]?.radar_diff` (`noise_floor` and `observed_shift`).

### 2.7 Dead End 4: `/replay` Attack Lab Metrics Were Static

* **What `test_001` Found:**
  The Attack Lab & Security Drift panel on `/replay` rendered static figures (`6.2%`, `2.4%`, `0/12`) even after launching new replay jobs.
* **How We Fixed It (`result_001`):**
  Updated `apps/web/src/app/replay/page.tsx` so `Hijack Success Rate`, `Over-Refusal Rate`, and `MCP Tool Poisoning Audit` update dynamically based on `activeJob.mode` (`attack_splice`, `step_locked`, `free_run`), `activeJob.repeat_n`, and `activeJob.pass_k_rate`.

### 2.8 Dead End 5: `/billing` Stripe Links Didn't Open & Enterprise Lacked CTA

* **What `test_001` Found:**
  Clicking `Upgrade to Pro` or `Manage Billing Portal` only updated a status string, and the `Enterprise` card had no action button.
* **How We Fixed It (`result_001`):**
  Updated `apps/web/src/app/billing/page.tsx` to open `checkout_url` / `portal_url` in a new tab (`window.open(..., "_blank", "noopener,noreferrer")`) with error handling, and added a **Contact Sales** CTA (`mailto:founders@meridian.dev`) on the `Enterprise` card.

### 2.9 Dead End 6: Missing RBAC Role Switcher in `apps/web`

* **What `test_001` Found:**
  `apps/api` enforced `Viewer`, `Engineer`, and `Security Admin` via `X-Meridian-Role`, but `apps/web` had no UI control to switch roles and test RBAC enforcement.
* **How We Fixed It (`result_001`):**
  Added `getCurrentRole()` / `setCurrentRole()` (`localStorage`-backed) in `apps/web/src/lib/api.ts` attaching `X-Meridian-Role` and `X-Meridian-Actor` headers to `apiFetch()`, and added the RBAC Role `<select>` (`Engineer`, `Security Admin`, `Viewer`) to `apps/web/src/components/AppShell.tsx`.

---

## 3. Security, Performance & Quality Posture

| Area | Verification Result |
| :--- | :--- |
| **SSRF Protection** | `validate_webhook_url()` blocks non-HTTP(S), `localhost`, `.local`, `.internal`, and private/link-local/loopback IPs (`422`). |
| **Fail-Closed Prod Secrets** | `MERIDIAN_ENV=production` refuses dev fallback secrets for Stripe webhooks, BYOK Vault, and Evidence Pack HMAC signing. |
| **Mutating RBAC** | `require_roles(request, ("Engineer", "Security Admin"))` enforced on all mutating endpoints; `Viewer` receives `403`. |
| **Write-Safety Guard** | Mutating tools are blocked from live execution during replay (`LiveWriteBlockedError`). |
| **Python Test Suite** | `56/56` `pytest` tests passing across `cassette_schema`, `infra/db`, `apps/proxy`, `apps/worker`, and `apps/api`. |
| **Next.js Production Build** | `eslint .`, `tsc --noEmit`, and `next build` all exit `0` across all `12` routes (including `/icon.png` cropped `256x256` favicon). |
| **GitHub Actions CI** | `Python CI`, `Node CI`, `Secret Scan`, `PR Hygiene`, and `CI Gate` all passing. |

---

## 4. Remaining Operational & Roadmap Items

1. **Host Environment (Optional for Live Local DB):** Start Docker Desktop and run `docker compose up -d postgres`, `alembic -c infra/db/alembic.ini upgrade head`, and `infra/db/seed.py` to switch `http://127.0.0.1:8000/health` from `503` preview mode to live Postgres 16 persistence.
2. **Interactive Chrome DevTools MCP:** Enable `chrome://inspect/#remote-debugging` in Chrome if automated DOM click-through via `chrome_devtools` MCP is desired.
3. **Final Roadmap Item (`#17` / `MRD-A13`):** Queued for after Harshita completes `marketing_page/`.
