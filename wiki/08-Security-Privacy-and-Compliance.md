# Security, Privacy & Compliance

Meridian is architected for production fintech, healthcare, and enterprise engineering teams.

---

## 1. Dual-Key Security Model
* **Live Proxy Traffic:** `Authorization`, `x-api-key`, and `x-goog-api-key` headers are read **in memory only**, forwarded over TLS, and **never written to disk, Postgres, or logs**.
* **Background Jobs (Encrypted BYOK Vault):** Canaries, Replay Lab, and Stack Bisect use dedicated rate-limited keys stored in `encrypted_provider_keys` using **AES-256-GCM** envelope encryption (`ciphertext` + random `key_nonce`), decrypted only inside worker memory.

## 2. Privacy-Safe PII Scrubbing
Both `PostgresExchangeSink` (inline tee) and `SessionPiiScrubber` (ingestion worker) replace sensitive entities with **consistent session-scoped placeholders** (`<<EMAIL_1>>`, `<<API_KEY_1>>`, `<<SSN_1>>`, `<<PHONE_1>>`, and **Luhn-validated** `<<CARD_1>>` so timestamps and trace IDs are never corrupted).

## 3. Write-Safety Guard (`LiveWriteBlockedError`)
During Replay Lab runs, any tool call marked `is_mutating=True` (explicitly or via `MUTATING_TOOL_PATTERN` matching `refund|charge|pay|email|send|delete|drop|write|edit|update|create|post|put|patch`) is **strictly blocked from live execution** and resolved via the 5-Rung Mock Ladder + Stateful Mock Overlay.

## 4. Spend Guardrails & Bounded Memory
* **`SpendGuard`:** Checks `usage_ledger` against `agents.max_daily_canary_spend_usd` before every canary or replay call (`SpendLimitExceeded`).
* **Bounded Proxy Buffers:** SSE tee buffers are capped (`MERIDIAN_MAX_CAPTURE_BYTES`, `2 MB` default), in-memory sinks use bounded `deque`, and `SqlAlchemyPolicyLookup` evicts stale/excess cache entries (`max_entries=10_000`).

## 5. Compliance Trail (EU AI Act) & Retention TTLs
* **TTL Reaper (`purge_expired_sessions`):** Deletes expired `sessions` in bounded batches matching `organizations.retention_days` (`7 | 30 | 365`).
* **Immutable `audit_logs`:** Records key rotations, rule changes, Migration Certificate approvals, and Circuit Breaker failovers.
* **Signed Evidence Packs:** Every Evidence Pack is signed with **HMAC-SHA256** (`MERIDIAN_EVIDENCE_SIGNING_KEY`).
