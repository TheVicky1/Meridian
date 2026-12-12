# Meridian Case Study 002 Analysis (`analysis_002`)

> **Date:** 2026-12-12  
> **Cycle Artifacts:** [test_002.md](test_002.md) -> [result_002.md](result_002.md) -> `analysis_002.md`  
> **Baseline -> Target:** `main` (`9e3f7cb`) -> `main` (`40bf20e`, PR `#42`)  
> **Scope:** Comprehensive technical post-audit of Verification Cycle `002`, explaining why each defect occurred, how each fix satisfies Meridian's architectural invariants, and what operational steps remain for full live-database & browser-automated testing.

---

## 1. Executive Summary

Case Study `001` verified that Meridian's core routes, API contracts, and primary user flows existed and compiled cleanly. Case Study `002` shifted from **surface availability** to **adversarial failure-mode, RBAC, multi-agent state-sync, and accessibility testing**:

1. **What happens when PostgreSQL 16 is down on non-`/health` endpoints?**  
   `apps/api` returned raw plain-text `500 Internal Server Error` (`B1`) instead of structured JSON `503 Service Unavailable`.
2. **What happens when `apps/api` rejects a mutation with `403` (`Viewer`), `402`, or `404`?**  
   `/fingerprint` threw unhandled promise rejections (`U1`), and `OnboardingWizard.tsx` masked `4xx` errors behind fake `"Control Plane API offline"` demo credentials (`U2`).
3. **What happens when switching themes, navigating pages, switching agents, or filtering cassettes?**  
   `AppShell.tsx` lost Cream mode on reload and didn't highlight active routes (`U3`), Cream mode rendered yellow `#f5e614` text on white surfaces (`U4`), `/billing` retained stale Circuit Breaker state across agent switches and lacked a `POST /migration-certificate` trigger (`U5`), and `/recorder` showed stale session details when search returned zero results (`U6`).

All `7` code-level defects (`B1`, `U1`-`U6`) were resolved in PR `#42` (`40bf20e`), increasing Python `pytest` coverage to `57/57` passing tests and keeping `apps/web` (`eslint`, `tsc --noEmit`, `next build` across `12` routes) green.

---

## 2. Root-Cause Taxonomy & Architectural Analysis

### 2.1 Graceful Degradation vs. Crash Masking (`B1` & `U2`)
A recurring subtle bug in resilient full-stack apps is **conflating offline fallback with client/authorization error handling**:
* **Backend Side (`B1`):** `apps/api` handled DB exceptions inside `/health` (`check_db_health()`), so `/health` correctly reported `503`, while every other DB-backed endpoint let `sqlalchemy.exc.OperationalError` bubble up as an unhandled `500`. Adding `@app.exception_handler(OperationalError)` in `apps/api/src/meridian_api/app.py` establishes a single uniform boundary: **database unavailability is always JSON `503`**, never an unstructured `500`.
* **Frontend Side (`U2`):** `OnboardingWizard.tsx` used a catch-all `catch {}` block designed for offline hackathon demos, which inadvertently caught `ApiHttpError` (`402`, `403`, `404`, `422`). By branching explicitly on `err instanceof ApiHttpError && err.status < 500`, Meridian preserves its offline preview fallback for `503`/network outages **without** hiding real authorization (`Viewer` role) or plan-limit rejections.

### 2.2 Multi-Agent State Synchronization & API Surface Completeness (`U5` & `U6`)
* **`/billing` (`U5`):** `cbEnabled`, `cbState`, and `canaryPct` were initialized once from `res.agents[0]` rather than reactively from `currentAgent`. In multi-agent organizations (`Pro` `5` agents, `Enterprise` unlimited), switching agents would silently display and risk overwriting Agent A's Circuit Breaker policy with Agent B's stale form values. Binding a `useEffect([currentAgent])` eliminates that cross-agent state leak. Additionally, wiring `issueMigrationCertificate()` (`POST /v1/agents/{agent_id}/migration-certificate`) closes the remaining read-only gap on the Migration Certificate panel.
* **`/recorder` (`U6`):** Asynchronous detail fetching (`getSessionDetail(selectedId)`) lacked an `active` cancellation flag and `filtered.length === 0` guard. Fast `j`/`k` key presses or typing a non-matching search query could leave stale cassette JSON on screen. Adding `loadingDetail`, cleanup cancellation, and an explicit empty-filter state keeps the master-detail view strictly consistent.

### 2.3 Design System & WCAG AA Compliance (`U3` & `U4`)
* **Theme & Navigation (`U3`):** `AppShell.tsx` supports both Dark (`#0a0a0a`) and Cream (`#f5f4ef`) themes plus keyboard shortcuts, but `lightMode` was ephemeral React state and sidebar links lacked `usePathname()` active highlighting. Persisting `meridian_theme` in `localStorage` and adding `aria-current="page"` improves both UX continuity and screen-reader accessibility.
* **Foreground Accent Contrast (`U4`):** `#f5e614` is Meridian's signature brand accent, ideal for dark backgrounds and black-text buttons (`bg-[var(--accent)] text-black`), but unreadable as foreground text on `#ffffff` / `#f5f4ef` (~`1.25:1` contrast). Splitting `--accent` (surface/fill) from `--accent-fg` (`#f5e614` in dark mode, `#92400e` in Cream mode) preserves brand identity in dark mode while achieving WCAG AA legibility in Cream mode.

---

## 3. Verification Against `AGENTS.md` Invariants

| Invariant | Status After `002` | Evidence |
| :--- | :--- | :--- |
| **Inline `<5ms` Fail-Open Proxy (`apps/proxy`)** | Preserved | `apps/proxy` untouched; `GET /health` -> `200`, `apps/proxy/tests` passing in `57/57` suite |
| **Dual-Key Security & BYOK Vault** | Preserved | `test_agents_and_vault.py` passing (`AES-256-GCM` decrypt & no plaintext leak) |
| **Write-Safety Guard & Statistical Rigor** | Preserved | `apps/worker/tests` passing inside `57/57` suite |
| **RBAC Enforcement (`Viewer` / `Engineer` / `Security Admin`)** | Strengthened | `U1` & `U2` now surface `403` RBAC errors cleanly instead of swallowing/rejecting |
| **Documentation Rule (No sub-`README.md`, zero em-dashes)** | Verified | `docs/docs.md` used instead of `docs/README.md`; `0` em-dashes across all `docs/002/*.md` |

---

## 4. Remaining Operational & Environment Items

1. **PostgreSQL 16 Live Persistence (`B2`):**
   * Start Docker Desktop on Windows, then run:
     ```powershell
     docker compose up -d postgres
     $env:DATABASE_URL="postgresql+psycopg://meridian:meridian@localhost:5432/meridian"
     .\.venv\Scripts\python.exe -m alembic -c infra/db/alembic.ini upgrade head
     .\.venv\Scripts\python.exe infra/db/seed.py
     ```
2. **Interactive Browser MCP (`chrome_devtools`) / Playwright:**
   * Enable `chrome://inspect/#remote-debugging` in Chrome (or install Playwright in `apps/web`) before Cycle `003` so live DOM clicks, visual screenshots, and browser console checks can run automatically alongside HTTP/API tests.
