# Troubleshooting & Runbook

Practical fixes for local development, PostgreSQL 16 migrations, proxy routing, and pytest runs.

---

## 1. `ModuleNotFoundError: No module named 'infra'` when running `pytest`
* **Cause:** Running the bare `pytest` binary inside a subpackage directory omits the repository root from `sys.path`.
* **Fix:** Always run tests from the repo root via `python -m pytest`:
  ```powershell
  .\.venv\Scripts\python.exe -m pytest packages/cassette_schema/tests infra/db/tests apps/proxy/tests apps/worker/tests -v
  ```

## 2. `alembic downgrade base --sql` fails in offline mode
* **Cause:** Alembic offline SQL mode requires an explicit `start:end` revision range for downgrades.
* **Fix:** Use `head:base`:
  ```powershell
  .\.venv\Scripts\python.exe -m alembic -c infra/db/alembic.ini downgrade head:base --sql
  ```

## 3. Proxy returns `200 OK` even when Postgres is down - where did the trace go?
* **Expected Behavior:** By design (`ADR-03`), `apps/proxy` is **strictly fail-open**. If `PostgresExchangeSink` or `SqlAlchemyPolicyLookup` fails or times out (`20ms`), the proxy logs a local warning and streams the upstream LLM response untouched so your production app never goes down.
* **Fix:** Check `DATABASE_URL` / `MERIDIAN_DATABASE_URL` and confirm `postgres:16` is healthy and migrations (`alembic upgrade head`) are applied.

## 4. `SpendLimitExceeded` raised during Canary or Replay
* **Cause:** Today's spend in `usage_ledger` reached `agents.max_daily_canary_spend_usd` (default `$2.00`).
* **Fix:** Increase `max_daily_canary_spend_usd` on the agent or wait for the UTC daily window reset.

## 5. `LiveWriteBlockedError` raised during Replay
* **Expected Behavior:** The **Write-Safety Guard** unconditionally blocks live execution of any tool with `is_mutating=True`.
* **Fix:** Ensure all replay tool calls resolve through `MockLadder.resolve(tool_call)` rather than calling live tool handlers.
