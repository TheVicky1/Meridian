# Meridian Case Study 002 Analysis (`analysis_002`)

> **Date:** 2026-12-12
> **Scope:** Complete end-to-end case study of Verification Cycle `002` ([test_002.md](test_002.md) -> [result_002.md](result_002.md)), covering newly uncovered backend error-handling gaps, UI/UX dead ends, WCAG light-mode contrast issues, and verification outcomes.

---

## 1. Executive Summary

Verification Cycle `002` audited the Meridian platform after Case Study `001` (`main` baseline `9e3f7cb`), focusing on deeper runtime failure modes, RBAC edge cases, state synchronization across multi-agent selection, and Cream (`html.light`) theme accessibility.

Cycle `002` identified **`2` backend/environment items (`B1`–`B2`)** and **`6` UI/UX & accessibility gaps (`U1`–`U6`)**. All code-level items (`B1` and `U1`–`U6`) were fixed and verified with **`57/57` Python `pytest` tests** and **`apps/web` lint/typecheck/build (`12/12` routes)** passing.

---

## 2. Findings vs. Resolutions

### 2.1 Backend & Runtime (`B1`–`B2`)

1. **`B1` - Raw `500` on Database Unavailability -> Structured `503` JSON:**
   * **Root Cause:** `apps/api/src/meridian_api/app.py` checked DB connectivity only on `/health`, so any DB-backed route threw an unhandled `sqlalchemy.exc.OperationalError` resulting in plain-text `HTTP 500 Internal Server Error` when PostgreSQL was offline.
   * **Fix:** Registered `@app.exception_handler(OperationalError)` returning JSON `503 Service Unavailable` (`{"detail": "Database unreachable. Start PostgreSQL or check DATABASE_URL."}`), bumped `FastAPI` `version` to `"1.0.0"`, and added `test_operational_error_returns_503_json` in `apps/api/tests/test_agents_and_vault.py`.
   * **Status:** Fixed and unit-tested (`57/57` pytest passing).

2. **`B2` - Local PostgreSQL 16 / Docker Desktop Environment:**
   * **Root Cause:** Docker Desktop Linux engine pipe was not running on the host machine during this pass (`503` on `/health`).
   * **Status:** Environment/operational prerequisite (codebase degrades cleanly to `503` JSON on API and preview fallback on UI).

### 2.2 UI/UX, Error Handling & Accessibility (`U1`–`U6`)

1. **`U1` - `/fingerprint` Unhandled Promise Rejections:**
   * **Root Cause:** `handleRuleToggle` and `handleCreateRule` lacked `try / catch`, causing silent failures / unhandled rejections on `403` (`Viewer` role) or `503`.
   * **Fix:** Added `ruleError` state, `try / catch`, and an inline error banner in `apps/web/src/app/fingerprint/page.tsx`.
2. **`U2` - `OnboardingWizard.tsx` `4xx` Error Masking:**
   * **Root Cause:** `handleCreate` and `handleQuickImport` caught all exceptions indiscriminately, showing fake demo credentials or incrementing `sessionCount` even on `403`/`402`/`404` API rejections.
   * **Fix:** Added `ApiHttpError` (`err.status < 500`) branching so real client/RBAC/plan errors are surfaced directly.
3. **`U3` - `AppShell.tsx` Navigation & Theme Persistence:**
   * **Root Cause:** Missing `usePathname()` active link styling, ephemeral `lightMode` state, and stale `v0.1` badge.
   * **Fix:** Highlighted active nav item via `usePathname()`, persisted `meridian_theme` in `localStorage`, and updated badge to `v1.0`.
4. **`U4` - `globals.css` Cream Mode WCAG Contrast:**
   * **Root Cause:** Bright yellow `--accent` (`#f5e614`) was used as foreground text color on white/cream surfaces (`~1.25:1` contrast).
   * **Fix:** Added `--accent-fg` (`#f5e614` dark / `#92400e` light) in `apps/web/src/app/globals.css` and updated `8` TSX files.
5. **`U5` - `/billing` Agent Switch Sync & Issue Certificate:**
   * **Root Cause:** Circuit Breaker form state did not re-sync when switching `selectedAgentId`, and `POST /v1/agents/{id}/migration-certificate` had no UI trigger.
   * **Fix:** Synced state on `currentAgent` change and added `issueMigrationCertificate()` + **Issue Certificate** button.
6. **`U6` - `/recorder` Loading & Empty-Filter State:**
   * **Root Cause:** Previously selected session remained visible when search filtering returned `0` results.
   * **Fix:** Added `loadingDetail` state, cancellation guard, and explicit empty-filter message.

---

## 3. Remaining Operational Items (Outside Code)

* **Start PostgreSQL 16 + Seed (`B2`):** Start Docker Desktop, run `docker compose up -d postgres`, `alembic -c infra/db/alembic.ini upgrade head`, and `python infra/db/seed.py` for live DB-backed end-to-end persistence.
* **Host Chrome Remote Debugging:** Enable `chrome://inspect/#remote-debugging` if interactive `chrome_devtools` MCP browser clicking is desired in future `00N` cycles.
