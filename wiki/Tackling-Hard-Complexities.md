# Tackling Hard Complexities & Production Edge Cases

Building a real, scalable AI reliability platform requires solving subtle distributed-systems, security, and statistical edge cases that break naive prototypes. Here is how Meridian solves each one:

---

## 1. SSE Streaming Tool-Call Delta Reassembly
* **Complexity:** Providers stream `tool_calls` across dozens of fragmented SSE chunks (`{"arguments": "{\"order"}` followed by `{"arguments": "_id\":\"1042\"}"}`), plus interleaved `thinking_delta` and `usage` blocks.
* **Meridian's Solution (`apps/proxy/src/meridian_proxy/adapters.py`):**
  * The proxy forwards raw SSE bytes to the customer **immediately** as they arrive (`aiter_bytes()`).
  * Concurrently, a bounded memory buffer (`max_capture_bytes = 2 MB`) tees the stream and reconstructs partial JSON tool arguments by `index` after the stream closes, extracting `thinking_tokens`, `cache_read_input_tokens`, `cache_write_input_tokens`, and `system_fingerprint` without delaying a single byte to the client.

## 2. Preventing Memory Leaks & OOM in the Proxy
* **Complexity:** Long-lived proxies handling multi-megabyte responses or millions of tenants can easily OOM if in-memory buffers, caches, or fallback queues grow unbounded.
* **Meridian's Solution:**
  * `InMemoryExchangeSink` uses a bounded `collections.deque(maxlen=10_000)`.
  * SSE tee buffers cap at `MERIDIAN_MAX_CAPTURE_BYTES` (excess bytes still stream to client, never buffered).
  * `SqlAlchemyPolicyLookup` caches agent policies with a `5s` TTL and `max_entries=10_000` eviction (expired first, then oldest).

## 3. Luhn-Safe Consistent PII Scrubbing
* **Complexity:** Naive regexes for 13-16 digit credit card numbers match **13-digit Unix millisecond timestamps** (`1765490000000`) and trace IDs, corrupting telemetry. Furthermore, naive redaction (`[REDACTED]`) breaks multi-turn replays when an agent needs to know whether two turns refer to the *same* email or *different* emails.
* **Meridian's Solution (`pii.py` & `db_policy.py`):**
  * **Luhn Checksum Gate:** Digit sequences only scrub to `<<CARD_1>>` if they pass `_luhn_valid()`, leaving timestamps and IDs untouched.
  * **Session-Scoped Token Map:** `alice@acme.com` maps deterministically to `<<EMAIL_1>>` across every turn and tool argument in a session, while `bob@acme.com` maps to `<<EMAIL_2>>`.
  * **Zero Raw PII in DB:** Even `PostgresExchangeSink` scrubs inline before inserting into `sessions`.

## 4. Replaying Unseen Tool Calls & Reads-After-Writes
* **Complexity:** When testing a new model in Replay Lab, it may call a tool with slightly different arguments, use a synonym tool (`fetch_order` vs `check_order`), or call a write tool (`update_ticket("closed")`) followed by a read (`get_ticket()`).
* **Meridian's Solution (`mock_ladder.py`):**
  * **Write-Safety Guard:** Any mutating tool (`is_mutating=True`) raises `LiveWriteBlockedError` if live execution is ever attempted.
  * **5-Rung Mock Ladder:** Resolves calls via `Exact (1.0)` -> `Normalized (0.9, including equivalent tool names)` -> `Nearest (0.75, indexed by tool_name)` -> `Constrained State Sim (0.5)` -> `Stop (0.0)`.
  * **Stateful Mock Overlay:** Blocked writes update an ephemeral per-session state map so subsequent reads in the same replay reflect the agent's own mutations.

## 5. Solving the $O(N^2 \times P)$ Permutation Bottleneck
* **Complexity:** Running 500-1,000 multivariate Energy-Distance permutations inside a loop recalculates `scipy.spatial.distance.cdist` hundreds of times, slowing down canary workers.
* **Meridian's Solution (`statistics.py`):**
  * `twin_sample_permutation_test` standardizes the combined sample matrix once and precomputes the full pairwise Euclidean distance matrix `dist_mat` **once before the permutation loop**, reducing each permutation to fast NumPy index slicing (`20x-50x` faster).

## 6. Eliminating the Hourly Multiple-Testing Trap
* **Complexity:** Checking `p < 0.05` every hour across 15 metrics virtually guarantees false alarms every few days (*AI Stupid Level* withdrew 492 false alarms for this exact reason).
* **Meridian's Solution:**
  * **Noise Floor Calibration (`p95`)** filters out natural model stochasticity.
  * **Sequential E-Value Sentinel** accumulates evidence multiplicatively without `alpha`-spending inflation.
  * **Benjamini-Hochberg FDR** controls false discoveries across all 8 Radar axes simultaneously.

## 7. Cross-Provider Circuit Breaker Failover
* **Complexity:** Failing over from `Anthropic /v1/messages` to `OpenAI /v1/chat/completions` requires changing more than the URL - the `system` field, `messages`, `thinking`, and endpoint subpath all differ.
* **Meridian's Solution (`translate.py`):**
  * `translate_subpath` maps `messages <-> chat/completions` and `translate_request_body` converts `Anthropic <-> OpenAI` payload schemas on the fly during `TRIPPED` failover.
