# Meridian Live Verification & QA Report (`test_002`)

> **Date:** 2026-12-12
> **Target:** `http://localhost:3000` (`apps/web`), `http://127.0.0.1:8000` (`apps/api`), and `apps/proxy`
> **Git Baseline:** `main` (`9e3f7cb`)
> **Scope:** Deep contract parity check across all `32` OpenAPI routes and `apps/web/src/lib/api.ts`, live HTTP probing of `apps/api` and `apps/proxy`, `56`-test `pytest` suite verification, and line-by-line interactive UI/UX, error-handling, state-sync, and WCAG contrast audit across all `apps/web` pages.
> **Note on Browser MCP:** Interactive `chrome_devtools` MCP attachment remained blocked on the host machine because Chrome remote debugging (`DevToolsActivePort`) was not enabled, and Playwright is not installed locally. All runtime endpoints, component handlers, CSS tokens, and API contracts were audited via live HTTP probing, `TestClient`, and source-level inspection.

---

## 1. Blockers & Backend Runtime Bottlenecks

1. **Unhandled SQLAlchemy `OperationalError` Returns Raw `HTTP 500` Plain Text (`B1`):**
   * **Where:** `apps/api/src/meridian_api/app.py` (missing global exception handler for `sqlalchemy.exc.OperationalError`).
   * **Observed Behaviour:** Live `GET http://127.0.0.1:8000/health` returned structured JSON `503` (`{"status":"degraded","service":"meridian-api","database":"unreachable"}`), **but** `GET http://127.0.0.1:8000/v1/agents` returned raw plain-text **`HTTP 500 Internal Server Error`** when PostgreSQL was unreachable.
   * **Impact:** `apps/web` and external API clients receive an unformatted `500` HTML/text error instead of a structured `503 Service Unavailable` JSON payload.
   * **Also in `app.py`:** `FastAPI(..., version="0.1.0")` is stale compared to the `v1.0` repository release tag.

2. **PostgreSQL 16 Docker Service Offline Locally (`B2`):**
   * **Where:** `docker ps -a` failed to connect to `npipe:////./pipe/dockerDesktopLinuxEngine`.
   * **Impact:** `http://127.0.0.1:8000/health` returns `503` (`database: unreachable`). All `apps/web` views fall back cleanly to seeded preview data, while live DB persistence requires starting Docker Desktop + `docker compose up -d postgres`.

---

## 2. UI/UX Dead Ends, Unhandled Rejections & Contrast Bugs

1. **`/fingerprint` - Unhandled Promise Rejections on Rule Toggle & Rule Creation (`U1`):**
   * **Where:** `apps/web/src/app/fingerprint/page.tsx` (`handleRuleToggle`, `handleCreateRule`).
   * **Dead End:** Neither handler wraps `updateRuleStatus()` or `createAgentRule()` in `try / catch`. If `apps/api` returns `403 Forbidden` (for example, when the sidebar RBAC role is set to `Viewer`) or `503`, clicking `Approve`, `Disable`, or `+ Add Rule` throws an unhandled promise rejection in the console with zero feedback to the user.

2. **`OnboardingWizard.tsx` - Swallows Real `ApiHttpError` (`4xx`) and Reports Fake Offline Fallback (`U2`):**
   * **Where:** `apps/web/src/components/OnboardingWizard.tsx` (`handleCreate`, `handleQuickImport`).
   * **Loophole:** `handleCreate` catches **all** errors (including `403 Forbidden`, `402 Plan limit`, `404 Organization not found`) and silently displays demo credentials with `"Control Plane API offline - showing interactive preview credentials."`. Similarly, `handleQuickImport` catches all errors and increments `sessionCount` even when the API rejects the import.
   * **Fix:** Check `err instanceof ApiHttpError && err.status < 500` so real `4xx` RBAC/validation/plan errors are surfaced directly instead of faking success or demo credentials.

3. **`AppShell.tsx` - Missing Active Nav Highlight, Unpersisted Theme, Stale `v0.1` Badge (`U3`):**
   * **Where:** `apps/web/src/components/AppShell.tsx`.
   * **UX Friction:** `usePathname()` is never used, so the sidebar never highlights the currently active route. `lightMode` (`Dark` / `Cream`) resets on page reload instead of persisting in `localStorage`. The sidebar header badge still reads `v0.1` instead of `v1.0`.

4. **`globals.css` - WCAG Contrast Failure in Cream (`html.light`) Mode (`U4`):**
   * **Where:** `apps/web/src/app/globals.css` and `style={{ color: "var(--accent)" }}` across `apps/web/src`.
   * **Impact:** `--accent` is `#f5e614` (bright yellow). In Cream mode (`--bg: #f5f4ef`, `--surface: #ffffff`), yellow text on white has a contrast ratio of ~1.25:1, making section eyebrow labels (`Layer 0 · Flight Recorder`, `60-Second Onboarding`, etc.) nearly unreadable.

5. **`/billing` - Stale Circuit Breaker State Across Agent Switches & Missing Issue Certificate Action (`U5`):**
   * **Where:** `apps/web/src/app/billing/page.tsx`.
   * **Bug:** `cbEnabled`, `cbState`, and `canaryPct` are initialized only on initial `listAgents()` load, so switching agents via the dropdown leaves the previous agent's Circuit Breaker settings in the form. In addition, `apps/api` exposes `POST /v1/agents/{id}/migration-certificate`, but `/billing` only calls `GET` and has no button to issue/refresh a certificate.

6. **`/recorder` - Missing Error/Empty-Selection Handling (`U6`):**
   * **Where:** `apps/web/src/app/recorder/page.tsx`.
   * **Friction:** When `filtered` becomes empty after typing a search query, `detail` still renders the previously selected session instead of an empty state, and `getSessionDetail` has no error/loading state.

---

## 3. Verified Baseline Passing Checks

* **Python Test Suite (`pytest`):** `56 passed in 8.05s` across `packages/cassette_schema/tests`, `infra/db/tests`, `apps/proxy/tests`, `apps/worker/tests`, and `apps/api/tests`.
* **Contract Parity:** All `29` `apiFetch(...)` endpoints in `apps/web/src/lib/api.ts` map cleanly to registered paths in `apps/api` OpenAPI (`32` total routes).
* **Layer 0 Proxy (`apps/proxy`):** `GET /health` verified in-process returning `200 {"status": "ok", "service": "meridian-proxy"}`.
* **Next.js Routes (`http://localhost:3000`):** `/` serving `200 OK` with `<html lang="en" class="dark">`.
