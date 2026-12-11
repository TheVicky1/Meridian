# The 6 Layers & Modules (A-G)

Meridian is structured as **6 deterministic & statistical layers** (`Layer 0` - `Layer 5`) mapped to **7 product modules** (`Module A` - `Module G`).

> **Important Mental Model:** Meridian is **not** a swarm of AI agents grading other AI agents. Every layer is deterministic software, proxy routing, or calibrated `NumPy`/`SciPy` statistics.

---

## Layer 0: Flight Recorder (`Module A` - Capture)
* **A1. One-Line Proxy Recorder:** Language-agnostic FastAPI + `httpx` proxy for OpenAI, Anthropic, and Gemini with SSE delta reassembly, prompt-caching telemetry, and SHA-256 multimodal attachment hashing.
* **A2. Stack Snapshot:** Stamps `model_id`, `provider`, `region`, `api_version`, `system_fingerprint`, `temperature`, `reasoning_effort`, `system_prompt_hash`, `tool_schema_hash`, and `sdk_harness_version`.
* **A3. Privacy-Safe Capture:** Consistent per-session PII tokenization (`<<EMAIL_1>>`, `<<API_KEY_1>>`, Luhn-validated `<<CARD_1>>`) so replays remain coherent.
* **A4. Trace Importers:** Langfuse, LangSmith, Braintrust, Phoenix, Kitaru, and OTel GenAI.
* **A5. Golden Set Picker:** Diversity clustering selecting 20-50 sessions covering every tool path and error edge case.
* **A6. Open Cassette Format (`v1.0`):** Published, portable JSON schema with zero vendor lock-in.

## Layer 1: Behaviour Fingerprint (`Module B` - The Core)
* **B1. Action Fingerprint:** Extracts tool sequence, tool counts, step count, retries, errors, stop reasons, refusal flag, clarifying-question rate, read-before-write ratio, thinking tokens, output tokens, cost, and latency.
* **B2. Behaviour Rules:** Declarative assertions (`precedes(check_order, issue_refund)`, `domain_allowlist(send_email, "@acme.com")`, `min_reads_before_edit`).
* **B3. Auto-Learned Rules:** *AgentRR*-style invariant mining across historical cassettes.
* **B4. 8-Axis Radar Diff View:** `File reads per edit`, `Thinking length`, `Tests run before done`, `Checks before write actions`, `Steps per task`, `Cost per task`, `Refusal rate`, `Latency`.
* **B5. Coding-Agent Pack:** `files_read_before_edit`, `tests_run_before_done`, `read_before_write_ratio`.
* **B6. Model Identity Check:** 8 deterministic probes verifying an endpoint matches its claimed model family.

## Layer 2: Drift Alarm (`Module C` - Always-On 24/7 Watchdog)
* **C1-C4. Statistical Engine:** Hourly Golden Set **Workload Canaries**, **Noise Floor Calibration**, **Twin-Sample Energy-Distance Permutation Test**, **Sequential E-value Sentinel**, and **Benjamini-Hochberg FDR**.
* **C5-C6. Logprob Canary & Route Compare:** `<$0.01/hr` 1-token tripwire + cross-platform comparison (`Anthropic API`, `Bedrock`, `Vertex`, `OpenRouter`).
* **C7-C9. Alerts, Deprecation Radar & Breaking-Change Watcher:** Slack/PagerDuty/Linear/Webhook alerts, retirement tracking (`gpt-4o`, `claude-opus-4-5`), and API parameter rejection detection.
* **C10. Drift Network:** Anonymized numeric deltas shared across customers (*"Downdetector for AI Behaviour"*).

## Layer 3: Replay Lab (`Module D`) & Attack Lab (`Module E`)
* **D1-D2. Step-Locked & Free-Run Replay:** Pinpoints `first_divergence_step` with **Semantic Trajectory Diff** (`fetch_order` ~ `get_order`).
* **D3-D4. 5-Rung Mock Ladder + Write-Safety Guard:** `Exact (1.0)` -> `Normalized (0.9)` -> `Nearest (0.75)` -> `Constrained State Sim (0.5)` -> `Stop (0.0)` with **Stateful Mock Overlay** and strict blocking of live mutating tools (`LiveWriteBlockedError`).
* **D5-D8. $\text{Pass}^k$ & What-If Grid:** $N$-repeat reliability scoring + `Model x Prompt x Effort x Temp` sweeps + monthly cost/latency forecasts.
* **E1-E5. Attack Lab:** Prompt-injection splicing into recorded tool outputs, MCP tool-description poisoning, Refusal Balance (`hijack_success_rate` vs. `over_refusal_rate`), and Security Drift tracking.

## Layer 4: Root Cause & Evidence (`Module F`)
* **F1-F4. Pinpoint & Isolation:** `First-Bad-Date` binary search, **Stack Bisect** percentage attribution (`effort 91% | model 5% | prompt 2% | tools 2%`), and **Counterfactual Blame** per step.
* **F5-F6. Evidence Pack:** Portable, HMAC-SHA256 signed JSON/PDF bundle + plain-English executive summary.

## Layer 5: Ship Gate & Auto-Protection (`Module G`)
* **G1-G2. Migration Certificate & Statistical CI Gate:** Automated `GO / NO-GO` scorecards + GitHub Action blocking PRs only on statistically verified regressions.
* **G3-G5. Canary Rollout, Circuit Breaker & Compliance Trail:** Deterministic traffic splitting, automated failover (including `Anthropic <-> OpenAI` payload translation), and immutable **EU AI Act** `audit_logs`.
