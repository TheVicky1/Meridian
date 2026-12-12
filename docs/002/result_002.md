# Meridian Resolution & Verification Report (`result_002`)

> **Date:** 2026-12-12  
> **Follow-Up To:** [test_002.md](test_002.md)  
> **Merged Baseline:** `main` (`40bf20e`, PR `#42`)  
> **Status:** All `7` code-level findings (`B1`, `U1`-`U6`) resolved, unit/build-verified (`57/57` Python `pytest` passing + `apps/web` `eslint`, `tsc --noEmit`, and `next build` passing across all `12` routes), and live-verified on restarted `http://localhost:3000` and `http://127.0.0.1:8000`.

---

## 1. Backend & Runtime Blockers Resolved (`B1`-`B2`)

### `B1` - Structured `503 Service Unavailable` JSON on Database `OperationalError`
* **Files Modified:**
  * `apps/api/src/meridian_api/app.py`
  * `apps/api/tests/test_agents_and_vault.py`
* **Exact Implementation:**
  1. Imported `OperationalError` from `sqlalchemy.exc` in `apps/api/src/meridian_api/app.py`.
  2. Registered `@app.exception_handler(OperationalError)` (`handle_db_operational_error`) inside `create_app()`:
     * Logs `database_unreachable` warning with `request.url.path` and exception message.
     * Returns `JSONResponse(status_code=503, content={"detail": "Database unreachable. Start PostgreSQL or check DATABASE_URL."})`.
  3. Updated `FastAPI(..., version="1.0.0")` to match the repository's `v1.0` release tag.
  4. Added `test_operational_error_returns_503_json()` in `apps/api/tests/test_agents_and_vault.py` using `httpx.ASGITransport(..., raise_app_exceptions=False)` against an unreachable SQLite path, asserting `res.status_code == 503` and `"Database unreachable" in res.json()["detail"]`.
* **Before vs. After Live Behaviour (`GET http://127.0.0.1:8000/v1/agents` while Postgres is stopped):**
  * **Before:** `HTTP 500 Internal Server Error` (raw plain text).
  * **After (Live Verified):** `HTTP 503` -> `{"detail":"Database unreachable. Start PostgreSQL or check DATABASE_URL."}`.

### `B2` - Local PostgreSQL 16 / Docker Desktop Environment
* **Observation:** Docker Desktop Linux engine pipe (`npipe:////./pipe/dockerDesktopLinuxEngine`) was not running on the host machine during this cycle.
* **Resilience Improvement:** With `B1` fixed, `apps/api` no longer crashes with raw `500`s when Postgres is offline, and `apps/web` falls back cleanly to seeded preview data where appropriate while surfacing structured `503` / `4xx` errors on explicit mutations.

---

## 2. UI/UX Dead Ends, Error Handling & Contrast Fixes (`U1`-`U6`)

### `U1` - `/fingerprint` Rule Mutation Error Handling
* **File Modified:** `apps/web/src/app/fingerprint/page.tsx`
* **Exact Implementation:**
  * Added `ruleError` state (`useState<string | null>(null)`).
  * Wrapped both `handleRuleToggle` (`updateRuleStatus`) and `handleCreateRule` (`createAgentRule`) in `try / catch` blocks that clear `ruleError` on start and populate `err instanceof Error ? err.message : ...` on failure.
  * Rendered a rose-bordered monospace error banner directly above the rule-creation form whenever `ruleError` is non-null.
* **Impact:** `Viewer` role `403` rejections and `503` DB-offline errors no longer trigger unhandled promise rejections in the browser.

### `U2` - `OnboardingWizard.tsx` Real `4xx` Error Surfacing
* **File Modified:** `apps/web/src/components/OnboardingWizard.tsx`
* **Exact Implementation:**
  * Imported `ApiHttpError` from `@/lib/api`.
  * In `handleCreate`: added `if (err instanceof ApiHttpError && err.status < 500) { setError(err.message); return; }` so `402` (plan limit), `403` (`Viewer` RBAC), `404` (invalid `org_id`), and `422` (validation) errors surface directly without generating fake `demoId` credentials.
  * Replaced the em-dash in `"Control Plane API offline - showing interactive preview credentials."`.
  * In `handleQuickImport`: added `setError(null)` and `if (err instanceof ApiHttpError && err.status < 500) { setError(err.message); return; }` so rejected imports do not falsely increment `sessionCount`.

### `U3` - `AppShell.tsx` Active Route Highlighting, Theme Persistence & `v1.0` Badge
* **File Modified:** `apps/web/src/components/AppShell.tsx`
* **Exact Implementation:**
  * Imported `usePathname` from `next/navigation`.
  * Added `active = pathname === item.href`, `aria-current={active ? "page" : undefined}`, and active border/background/text styling (`--border`, `--bg`, `--accent-fg`) on sidebar links.
  * Hydrated `lightMode` from `window.localStorage.getItem("meridian_theme") === "light"` on mount and persisted `"light"` / `"dark"` changes back to `localStorage`.
  * Updated sidebar header badge from `v0.1` to `v1.0`.

### `U4` - `globals.css` WCAG Contrast in Cream (`html.light`) Mode
* **Files Modified (`9` total):**
  * `apps/web/src/app/globals.css`
  * `apps/web/src/components/OnboardingWizard.tsx`
  * `apps/web/src/app/alarms/page.tsx`
  * `apps/web/src/app/billing/page.tsx`
  * `apps/web/src/app/fingerprint/page.tsx`
  * `apps/web/src/app/recorder/page.tsx`
  * `apps/web/src/app/replay/page.tsx`
  * `apps/web/src/app/root-cause/page.tsx`
  * `apps/web/src/app/weather/page.tsx`
* **Exact Implementation:**
  * Added `--accent-fg: #f5e614;` in `:root` (dark mode) and `--accent-fg: #92400e;` in `html.light` (Cream mode).
  * Updated `19` foreground `color: "var(--accent)"` usages to `color: "var(--accent-fg)"`, preserving `--accent` (`#f5e614`) for `backgroundColor` buttons/badges paired with `text-black`.

### `U5` - `/billing` Circuit Breaker Sync & Issue Certificate Action
* **Files Modified:**
  * `apps/web/src/lib/api.ts`
  * `apps/web/src/app/billing/page.tsx`
* **Exact Implementation:**
  * Added `issueMigrationCertificate(agentId, { source_model, target_model })` in `apps/web/src/lib/api.ts` calling `POST /v1/agents/${agentId}/migration-certificate` (re-throwing `ApiHttpError` when `status < 500`, falling back to seeded cert only when offline/`5xx`).
  * Added a `useEffect([currentAgent])` in `apps/web/src/app/billing/page.tsx` syncing `cbEnabled`, `cbState`, and `canaryPct` whenever the selected agent changes.
  * Added `handleIssueCertificate` and an **Issue Certificate** button next to **Print Certificate**.

### `U6` - `/recorder` Loading, Cancellation & Empty-Filter State
* **File Modified:** `apps/web/src/app/recorder/page.tsx`
* **Exact Implementation:**
  * Added `loadingDetail` state (`useState(false)`), empty `selectedId` guard, `active` cleanup flag, and `try / catch / finally` around `getSessionDetail(selectedId)`.
  * Updated the right-hand detail panel to render `"Loading OpenCassette v1.0 trace..."` while loading and `"No sessions match the current filter. Clear the search query to inspect recorded cassettes."` when `filtered.length === 0`.

---

## 3. Complete Post-Fix Verification Matrix

| Check | Command / Target | Observed Result |
| :--- | :--- | :--- |
| **Python Full Suite** | `.\.venv\Scripts\python.exe -m pytest packages/cassette_schema/tests infra/db/tests apps/proxy/tests apps/worker/tests apps/api/tests -q` | **`57 passed in 12.63s`** (up from `56`, includes new `test_operational_error_returns_503_json`) |
| **Web Lint** | `apps/web`: `npm run lint` (`eslint .`) | **Exit `0`** (zero warnings/errors) |
| **Web Typecheck** | `apps/web`: `npm run typecheck` (`tsc --noEmit`) | **Exit `0`** (zero TypeScript errors) |
| **Web Production Build** | `apps/web`: `npm run build` (`next build`) | **Exit `0`**, `12/12` static/app routes compiled (`/`, `/_not-found`, `/alarms`, `/billing`, `/fingerprint`, `/icon.png`, `/recorder`, `/replay`, `/root-cause`, `/weather`) |
| **Live Restarted API** | `GET http://127.0.0.1:8000/v1/agents` (Postgres offline) | **`503`** `{"detail":"Database unreachable. Start PostgreSQL or check DATABASE_URL."}` |
| **Live Restarted Web** | `GET http://localhost:3000` | **`200 OK`** |
| **GitHub Actions CI (PR `#42`)** | `Detect Project Stacks`, `PR Hygiene`, `Secret Scan`, `Node CI (apps/web)`, `Python CI` (`5` packages), `CI Gate` | **All checks passed**, merged into `main` (`40bf20e`) |
