# Meridian Resolution & Verification Report (`result_001`)

> **Date:** 2026-12-12  
> **Follow-Up To:** [test_001.md](test_001.md)  
> **Status:** All code-level blockers, dead ends, static UI gaps, and security bottlenecks resolved and verified (`56/56` Python `pytest` passing + `apps/web` `eslint`, `tsc --noEmit`, and `next build` passing).

---

## 1. Blockers Resolved

| Blocker from `test_001.md` | Resolution Implemented | Files Updated |
| :--- | :--- | :--- |
| **`GET /v1/agents` returned `422`** (required `org_id` query param) | Made `org_id: str | None = None` optional on `GET /v1/agents` so `apps/web` loads agents cleanly with or without `org_id` filter; added test coverage. | `apps/api/src/meridian_api/routes/agents.py`, `apps/api/tests/test_agents_and_vault.py` |
| **Deterministic Org UUID mismatch** (`seed.py` random `uuid4()` vs `OnboardingWizard.tsx` default) | Updated `seed.py` to use deterministic dev UUIDs (`00000000-0000-0000-0000-000000000001` org, `00000000-0000-0000-0000-00000000c0de` agent) and added `GET /v1/orgs` for workspace discovery. | `infra/db/seed.py`, `apps/api/src/meridian_api/routes/billing.py` |
| **Local Postgres 16 / Docker environment note** | Attempted `docker compose up -d postgres`; Docker Desktop Linux engine pipe was not started on the host machine (`npipe:////./pipe/dockerDesktopLinuxEngine`). All `apps/web` routes remain 100% functional via preview fallback, and live Postgres connects automatically once Docker Desktop is started and `docker compose up -d postgres` + `alembic upgrade head` + `seed.py` are run. | `infra/db/seed.py` |

---

## 2. Dead Ends & Static UI Gaps Fixed

1. **`/root-cause` -> `Export Evidence Pack` Offline/Seeded Download Fixed:**
   * Replaced raw `<a href=...>` navigation with `downloadEvidencePack()` in `apps/web/src/lib/api.ts` and `apps/web/src/app/root-cause/page.tsx`.
   * Fetches signed JSON from `GET /v1/alarms/{id}/evidence-pack` when live, and seamlessly generates a complete client-side `meridian-evidence-pack-{id}.json` download when Postgres is offline or inspecting seeded alarms.
2. **`/root-cause` -> Dynamic Plain-English Provider Evidence Report:**
   * Interpolates `activeAgent.name`, `activeAlarm.confidence_pct`, `activeAlarm.radar_diff.summary`, `bisect.primary_cause`, and the top `bisect.dimensions` blame percentage dynamically instead of hardcoded `code-fixer-v2` / `91%`.
3. **`/alarms` -> Notification Channel Config UI & Dispatch Alert + Dynamic Noise Floor:**
   * Added `listAlertChannels()`, `createAlertChannel()`, and `dispatchAlarm()` in `apps/web/src/lib/api.ts`.
   * Added the **Alert Notification Channels (SSRF-Protected)** form (`Slack`, `PagerDuty v2`, `Linear`, `Jira`, `Email`, `HMAC Webhook`) and per-alarm **Dispatch Alert** button in `apps/web/src/app/alarms/page.tsx`.
   * Derived `noiseFloorData` dynamically from `alarms[0]?.radar_diff` (`noise_floor`, `observed_shift`).
4. **`/replay` -> Dynamic Attack Lab Metrics:**
   * Updated the **Attack Lab & Security Drift** panel in `apps/web/src/app/replay/page.tsx` to reflect `activeJob.mode` (`attack_splice`, `step_locked`, `free_run`), `repeat_n`, and `pass_k_rate` dynamically.
5. **`/billing` -> Stripe Redirects & Enterprise Contact Sales CTA:**
   * `Upgrade to Pro` and `Manage Billing Portal` now open the returned Stripe `checkout_url` / `portal_url` in a new tab (`window.open(..., "_blank", "noopener,noreferrer")`) with error surfacing.
   * Added a **Contact Sales** CTA (`mailto:founders@meridian.dev`) on the `Enterprise` plan card.
6. **Global Sidebar -> Live RBAC Role Switcher:**
   * Added `getCurrentRole()` / `setCurrentRole()` (`Engineer`, `Security Admin`, `Viewer`) in `apps/web/src/lib/api.ts` and a role selector in `apps/web/src/components/AppShell.tsx` that attaches `X-Meridian-Role` and `X-Meridian-Actor` to every `apiFetch()` request.

---

## 3. Verification Summary

* **Python Test Suite (`pytest`):** `56/56` passed (`packages/cassette_schema/tests`, `infra/db/tests`, `apps/proxy/tests`, `apps/worker/tests`, `apps/api/tests`).
* **Next.js Web (`apps/web`):** `npm run lint` (`eslint .`), `npm run typecheck` (`tsc --noEmit`), and `npm run build` (`next build` across all 12 static/app routes including `/icon.png`) all exited `0`.
* **Live Local Servers:** `http://localhost:3000` (`apps/web`) and `http://127.0.0.1:8000` (`apps/api`) restarted and serving updated builds.
