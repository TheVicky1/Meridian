# Quickstart & Integration

Connect any AI agent (in Python, TypeScript, Go, or Rust) to Meridian in under **60 seconds** with **zero SDK lock-in**.

---

## 1. One-Line Proxy Setup (Live Traffic)

Change only your provider Base URL environment variable and pass your normal provider API key:

```env
# OpenAI
OPENAI_API_KEY=sk-proj-your-key
OPENAI_BASE_URL=https://proxy.meridian.dev/a/<agent_id>/openai/v1

# Anthropic
ANTHROPIC_API_KEY=sk-ant-your-key
ANTHROPIC_BASE_URL=https://proxy.meridian.dev/a/<agent_id>/anthropic/v1

# Gemini
GEMINI_BASE_URL=https://proxy.meridian.dev/a/<agent_id>/gemini/v1beta
```

### Optional Tracing Headers
* `X-Meridian-Session-Id`: Groups multi-turn LLM calls and sub-agent loops into a single `OpenCassetteV1` session.
* `traceparent`: W3C distributed trace correlation (`otel_trace_id`).
* `X-Meridian-Harness`: Stamps your agent harness/SDK version in `StackSnapshot`.

> **Fail-Open Guarantee:** Meridian forwards your `Authorization` / `x-api-key` header in memory only (never written to disk or logs) and streams SSE chunks back with `<5ms` overhead. If Postgres or background recording ever fails, your production LLM call still succeeds untouched.

---

## 2. Background Key Vault (BYOK)

Hourly **Workload Canaries**, **Replay Lab**, and **Stack Bisect** run asynchronously when your app is idle. Add a dedicated, rate-limited provider key to Meridian's **Encrypted BYOK Vault** (`POST /v1/agents/{id}/keys`) along with a hard `max_daily_canary_spend_usd` cap (default `$2.00/day`).

---

## 3. Existing Trace Importers ("Keep Your Tool, Add Us On Top")

Already using an observability tool? Import historical traces directly into `OpenCassetteV1` via `POST /v1/imports/{source}`:
* **Langfuse** (`langfuse`)
* **LangSmith** (`langsmith`)
* **Braintrust** (`braintrust`)
* **Arize Phoenix** (`phoenix`)
* **Kitaru** (`kitaru`)
* **OpenTelemetry GenAI** (`otel`)
