# Meridian - Complete Project Context, Architecture & Product Blueprint

> **Tagline:** *"The black box recorder for the age of AI agents."* · *"Autonomy without a record is just hope."* (`detect · replay · prove`)  
> **Event / Context:** Goa Buildathon 2027 · Open Innovation | **Team Size:** 3 Engineers  
> **Goal:** Build a fully functional, scalable, production-grade B2B SaaS product (no throwaway shortcuts, no architectural loose ends). See [ARCHITECTURE.md](ARCHITECTURE.md) for the full technical blueprint.

---

## 1. The Problem Statement & Why Now

Companies running AI agents in production (issuing refunds, editing code, sending emails, calling APIs) cannot tell when their agent's behaviour silently changes - whether **they** changed a prompt/tool/config, or the **AI provider** silently changed model weights, safety filters, routing, or default settings underneath them - until customers complain or money is lost.

### Real-World Proof & Market Timing
* **The Core Pain ("Your agent changed. Your customers noticed first."):**
  * **45%** of teams say an AI agent passed their evals, then failed in front of customers; only **4%** trust automated evaluation on its own.
  * **81%** of large enterprises run **3+ model families** (up from 68%), requiring a neutral cross-provider check.
  * **57%** of teams run agents in production and **89%** already trace them, yet only **37%** check quality on live traffic (*LangChain State of Agent Engineering 2025*). **Meridian sells that missing check.**
* **4 Named Historical Incidents ("Even the AI labs miss it. Every time, users caught it first."):**
  * **Jul 2023 (Stanford · Berkeley):** *"Same GPT-4 name, very different model"* - Prime-number accuracy fell from **97.6% → 2.4%** between March and June.
  * **Apr 2025 (OpenAI):** GPT-4o update rolled back after **4 days** after turning sycophantic (*"our offline evaluations generally looked good"*).
  * **Aug–Sep 2025 (Anthropic):** Three infra bugs caused a month of degradation, hitting up to **16% of Sonnet 4 requests** across Anthropic API, AWS Bedrock, and Google Vertex (*"The evaluations we ran simply didn't capture it"*).
  * **Mar–Apr 2026 (Anthropic · AMD):** *"Claude Code got lazier. A customer proved it."* An AMD AI director mined **6,852 sessions** (**234,760 tool invocations**): file reads per edit fell **6.6 → 2.0** (`Read %`: 46.5% → 31.0%, `Edit %`: 7.1% → 15.4%); postmortem came **21 days later**.
* **Additional 2026 Shifts & Forced Migrations:**
  * **March 2026:** Provider lowered `thinking_effort` (`high → medium`), causing coding agents to read fewer files before editing.
  * **April 2026:** Harness/SDK-layer regression (nobody versions the harness).
  * **October 21, 2026:** Anthropic API version breaking change rejecting `temperature`; Google silently redirecting dated model names to newer ones.
  * **Forced migrations:** Model retirements (e.g., GPT-4o / 4.1 retiring Jan 14; Opus 4.5 retiring Jan 22) force regular re-testing.
* **Market Size & Why Now:**
  * **40%** of enterprise apps get AI agents by end of 2026, up from `<5%` (*Gartner*).
  * **40%+** of agentic AI projects scrapped by 2027, partly over weak risk controls (*Gartner*).
  * **\$4.95B** agentic AI observability market by 2032, **42% CAGR** (*MarketsandMarkets*).
* **Eval vacuum & conflict of interest:** OpenAI shut down its Evals product (Nov 30, 2026). Major vendors are owned by labs/clouds/security giants (OpenAI owns Promptfoo, Cisco owns Galileo, CrowdStrike owns Fiddler, ClickHouse owns Langfuse). Providers cannot be trusted to alarm on themselves.
* **Why text-grading fails:** LLM wording changes every run. **Action patterns** (which tools are called, in what order, how many steps, how many files read, refusal rate, thinking length) are stable - meaning shifts in action patterns are meaningful.

---

## 2. Core Mental Model: "Layers" vs. "Agents" & Real-Time vs. Async

Every member of the team must share this exact mental model:

1. **What is an "Agent"?**
   * An **Agent** is the *customer's* AI system that Meridian monitors (e.g., `refund-bot-prod`, `code-fixer-v2`, `support-triage`).
   * In pricing ("Free: 1 agent"), **1 agent = 1 monitored customer AI agent**.
2. **Are Meridian's components "Agents" or "Layers"?**
   * Meridian is **NOT** a swarm of AI agents. Using flaky LLMs to judge other LLMs creates the exact unpredictability we are solving.
   * Meridian's components are **Layers (0–5)** conceptually and **Modules (A–G)** in code/UI - deterministic software, proxy routing, mathematical/statistical engines, and controlled replay runners.
3. **Critical Execution Split - Inline (Real-Time) vs. Out-of-Band (Asynchronous):**
   * **INLINE (Synchronous, <5ms overhead):** **ONLY Layer 0 (Passthrough Proxy) and Layer 5 (Circuit Breaker routing)** touch live user requests. If a user asks Codex *"Who is the President of the USA?"* or *"Fix auth.py"*, Meridian forwards the request to OpenAI/Anthropic immediately and streams the response straight back. **Zero replays, zero statistical tests, zero attack simulations run while the user waits.**
   * **OUT-OF-BAND (Asynchronous, Background):** After the response finishes streaming, Meridian copies the session in the background to run **Layer 0** (scrub + save Open Cassette), **Layer 1** (extract Action Fingerprint + check Rules), **Layer 2** (hourly scheduled Canaries + statistical tests), **Layer 3** (on-demand/CI Replay & Attack Lab), and **Layer 4** (Root Cause & Evidence Pack).

---

## 3. The 6-Layer / 7-Module Product Architecture

### Layer 0: Flight Recorder (`Module A` - Capture)
* **A1. One-Line Proxy Recorder:** Change 1 env var (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / Gemini base URL). Language-agnostic, zero SDK lock-in. Supports SSE streaming (`stream: true`), tool-call deltas, prompt-caching hit/miss headers, and attachment hashing (images/PDFs without storing giant blobs).
* **A2. Stack Snapshot:** Stamps every session with `model_id`, `provider`, `region`, `api_version`, `system_fingerprint`, `temperature`, `reasoning_effort`, `system_prompt_hash`, `tool_schema_hash`, and `sdk_harness_version`.
* **A3. Privacy-Safe Capture:** Replaces PII/secrets (emails, API keys, phone numbers, SSNs) with **consistent fake tokens** (e.g., `alice@acme.com` → `<<EMAIL_01>>`) so multi-turn replays remain coherent. *(Enterprise adds a client-side/VPC edge redaction sidecar so raw PII never leaves customer infra).*
* **A4. Trace Importers:** Import existing traces from **Langfuse, LangSmith, Braintrust, Arize Phoenix, Kitaru**, plus **OpenTelemetry GenAI** and **OpenInference**. ("Keep your current tool, add us on top.")
* **A5. Golden Set Picker:** Clusters recorded sessions by tool path, intent, and edge cases to select a small, representative **Golden Set** (e.g., 20–50 sessions).
* **A6. Open Cassette Format:** Published, non-proprietary JSON/Parquet session format so customers are never locked in.

### Layer 1: Behaviour Fingerprint (`Module B` - The Core)
* **B1. Action Fingerprint:** Extracts a numeric behavioural vector per session:
  * Tool call sequence & transitions, tool frequency
  * Step count, retries, errors, stop reasons
  * Refusal rate, clarifying-question rate
  * Read-before-write ratio
  * Thinking/reasoning token length, answer length
  * Cost (`$`) and Latency (TTFT & total)
* **B2. Behaviour Rules:** Plain-English business policies enforced on every session (e.g., *"Must call `check_order` before `issue_refund`"*, *"Never email outside `@company.com`"*).
* **B3. Auto-Learned Rules:** Mines historical cassettes for 100%-consistent invariants (based on *AgentRR* research) and alerts if an invariant breaks.
* **B4. Fingerprint Diff View:** Side-by-side **8-Axis Radar Chart** (`File reads per edit`, `Thinking length`, `Tests run before done`, `Checks before write actions`, `Steps per task`, `Cost per task`, `Refusal rate`, `Latency`) + plain-English explanation (e.g., *"Refunds without order check: 0% → 14%"*).
* **B5. Coding-Agent Pack:** Specialized metrics for Claude Code / Codex-style agents: `files_read_before_editing`, `tests_run`, `files_touched`, `user_interrupts`.
* **B6. Model Identity Check:** ~8 lightweight probe questions (based on *LLMmap* research, >95% accuracy) to verify the endpoint is genuinely the model it claims to be (catches quiet reseller/router swaps).

### Layer 2: Drift Alarm (`Module C` - Always-On 24/7 Watchdog)
* **C1. Workload Canary:** Re-runs the customer's fixed **Golden Set** against the live model every hour or day (isolating provider changes from changing user inputs).
* **C2. Noise Floor Calibration:** Runs the baseline model against itself $N$ times to measure natural LLM randomness. Only shifts above this noise floor trigger alarms (avoids the *AI Stupid Level* 492-false-alarm failure).
* **C3. Twin-Sample Test:** Permutation / energy-distance statistical test comparing Baseline vs. Current fingerprints, outputting confidence % and per-session verdicts (based on *Stanford Model Equality Testing* & *2026 Behavioral Fingerprints*).
* **C4. Always-On Sentinel (Sequential Statistics):** Uses **e-values** so hourly repeated checking does not inflate false-positive rates; cleanly resets baseline after a confirmed shift.
* **C5. Logprob Canary:** Ultra-cheap 1-token probe (~1/1000th the cost) as an instant early-warning tripwire wherever providers return logprobs.
* **C6. Provider Route Compare:** Tests the same model across **Anthropic API, AWS Bedrock, Google Vertex, and OpenRouter** to catch platform-specific bugs.
* **C7. Alerts with Evidence:** Slack, Email, PagerDuty/Opsgenie, Linear/Jira, and Webhook alerts linking directly to the statistical proof.
* **C8. Deprecation Radar:** Tracks provider model retirement dates, maps which customer agents still depend on dying models, and auto-starts migration reports.
* **C9. Breaking-Change Watcher:** Detects silent API parameter rejections or dated-model redirects.
* **C10. Drift Network ("Downdetector for AI Behaviour"):** Aggregates **anonymized numeric deltas only** across all customers (e.g., *"38 companies saw Sonnet's tool-call rate shift at 14:00 UTC"*). **Core long-term data moat.**

### Layer 3: Replay Lab (`Module D`) & Attack Lab (`Module E`)
* **D1. Step-Locked Replay:** Feeds the candidate model the exact recorded history up to step $t$ and compares its single next action (prevents cascading drift).
* **D2. Free-Run Replay + First Divergence:** Lets the candidate model run end-to-end and pinpoints the exact step where it first diverges.
* **D3. 5-Rung Mock Ladder + Fidelity Score:** Resolves tool calls during replay in order: *(1) Exact match → (2) Normalized match → (3) Nearest similar recording → (4) Constrained simulated answer → (5) Stop*. Every step down visibly lowers the **Fidelity Score (0–100%)**.
* **D4. Write-Safety Guard:** Mutating tools (`issue_refund`, `send_email`, `delete_file`, `charge_card`) are **blocked by default** during replay - never executed live.
* **D5. Repeat Runs + $\text{Pass}^k$:** Replays each session $N$ times and reports $\text{Pass}^k$ ("passes every single time") reliability from *tau-bench*.
* **D6. Semantic Trajectory Diff:** Aligns old and new steps side-by-side, treating equivalent tools (`get_order` ≈ `fetch_order`) as near-equal and highlighting argument-level diffs.
* **D7. Cost & Latency Forecast:** Projects monthly dollar and latency impact on real traffic volume.
* **D8. What-If Grid:** Matrix sweep across `Model × Prompt × Reasoning Effort × Temperature`.
* **D9. Cut-Point Replay:** Runs chosen steps live and replays the rest from recording (*Microsoft Chronicle* research).
* **D10. Bit-Exact Mode:** Batch-invariant kernels for self-hosted models (*Thinking Machines* research) for 100% deterministic replay.
* **E1. Injection Splice:** Injects prompt-injection payloads into real recorded tool outputs (web pages, emails, files) and measures hijack rate on customer traffic.
* **E2. Attack Library:** *AgentDojo*-based (MIT) + adaptive attacks.
* **E3. Refusal Balance:** Tracks both *harmful compliance* (hijacked) and *over-refusal* (refusing legitimate requests).
* **E4. Tool & MCP Poisoning Replay:** Tests malicious tool descriptions and poisoned MCP servers.
* **E5. Security Drift:** Re-runs attack suites after model changes (e.g., *"New model is 3× easier to hijack"*).

### Layer 4: Root Cause & Evidence (`Module F`)
* **F1. First-Divergence Pinpoint:** Exact step where behaviour split.
* **F2. Stack Bisect:** Systematically flips one variable at a time (`model`, `reasoning_effort`, `system_prompt`, `provider_route`) and replays to output a **percentage cause attribution** (e.g., `effort 91% | model 5% | prompt 2% | tools 2%`), cleanly separating *customer code changes* from *provider-side changes*.
* **F3. Counterfactual Root Cause:** Re-runs individual steps with swapped inputs to assign a "blame score" per step (*DoVer* & *CausalFlow* research; log-only tools find the failing step only 11–14% of the time).
* **F4. First-Bad-Date:** Binary-searches canary history to find the exact hour drift began.
* **F5. Evidence Pack:** Single portable, signed JSON/PDF bundle containing replay recipe, p-values/e-values, stack hashes, and before/after examples - ready for Anthropic/OpenAI support, leadership, or auditors.
* **F6. Plain-English Report:** Executive summary (e.g., *"Since 4 Mar your agent skips order verification in 14% of refunds (95% confidence). Likely cause: reasoning effort high → medium."*).

### Layer 5: Ship Gate & Auto-Protection (`Module G`)
* **G1. Migration Certificate:** Automated Go/No-Go report for `Model A → Model B` across Behaviour, Safety, Cost, and Latency on real traffic.
* **G2. Statistical CI Gate:** GitHub Action that blocks PRs *only* on statistically significant regressions (noise-floor calibrated, never flaky).
* **G3. Shadow & Canary Rollout:** Routes 5% of live traffic to a new model/prompt and auto-rolls back if the fingerprint shifts.
* **G4. Circuit Breaker:** Automatically fails over live proxy traffic to a pre-approved backup model/provider route when a Critical Drift Alarm fires.
* **G5. Compliance Trail:** Immutable post-market monitoring & approval logs supporting **EU AI Act** high-risk AI requirements.

---

## 4. Production-Grade Hardening (Closing All Loose Ends)

To ensure Meridian is a real, scalable B2B SaaS and not just a hackathon script, we include:
1. **Zero-Latency Fail-Open Proxy:** Async teeing (<5ms p99 overhead). If Meridian's recorder/storage fails, traffic still routes to the upstream LLM provider.
2. **Multi-Turn & Sub-Agent Session Stitching:** Support `X-Meridian-Session-Id` and W3C `traceparent` headers + heuristic thread reconstruction for distributed/async agent loops.
3. **Stateful Mock Environment:** Ephemeral in-memory state overlay during replay so blocked writes (e.g., `update_ticket("closed")`) are reflected in subsequent reads (`get_ticket()`) within the same replay session.
4. **Multiple-Hypothesis Correction:** False Discovery Rate (FDR / Benjamini-Hochberg) control across 15+ simultaneous fingerprint metrics + Severity Tiers (Info / Warning / Critical).
5. **Hard Spend Guardrails & Sample-Size Planner:** Per-workspace `max_daily_canary_spend` and `max_replay_tokens` caps, prompt-caching ordering, cheap checks first, and a **Sample-Size Planner** (e.g., *"To detect a 3-point drop you need 140 sessions × 3 runs, costing ~\$X"*).
6. **Enterprise Security & Storage Lifecycle:** KMS/AES-256 BYOK Vault, RBAC + SAML/OIDC SSO, immutable audit logs, Hot storage (Postgres/ClickHouse) + Cold compressed S3/GCS Open Cassettes with plan-based TTLs, plus **Deployment Options** (Cloud, Self-Host, VPC, On-Prem for regulated industries).
7. **Ecosystem Integrations & Polished UX:** Slack, PagerDuty/Opsgenie, Linear/Jira, GitHub PR Bot, OpenTelemetry exporter, optional 5-line framework hooks (LangGraph, CrewAI, Claude Agent SDK), and a polished dashboard (**dark mode, keyboard shortcuts, mobile compatibility**).

---

## 5. Real-World Operational & System Flow (Step-by-Step)

1. **Registration:** User creates an Agent (`ag_9f2a...`), receives `mrd_live_xxx` ingestion token and Proxy Base URL (`https://proxy.meridian.dev/a/ag_9f2a/openai/v1`).
2. **Dual-Key Connection:**
   * **Live Traffic (No Key Stored):** App sets `OPENAI_BASE_URL` to Meridian's proxy and passes its normal `Authorization: Bearer sk-...` header. Meridian reads it in memory, forwards over TLS, streams back, and **never writes the live key to disk**.
   * **Background Canaries & Replays (Encrypted BYOK Vault):** User stores a rate-limited provider key in Meridian's KMS/AES-256 vault with a hard daily spend cap (e.g., `$2/day`).
3. **Capture (Layer 0):** Proxy tees completed streams → stitches multi-turn sessions → scrubs PII consistently → stamps Stack Snapshot → writes Open Cassette.
4. **Baseline (Layer 1):** Worker extracts Action Fingerprints → checks/mines Behaviour Rules → picks Golden Set → runs Noise Floor Calibration.
5. **24/7 Watchdog (Layer 2):** Hourly Logprob Canary → Golden Set Workload Canary → Twin-Sample + E-value test → strips text and sends numeric delta to Drift Network → fires Alert if above Noise Floor.
6. **Investigation (Layer 4):** First-Bad-Date search → Stack Bisect (prompt hash vs model vs effort vs route) → Counterfactual Blame → exports Evidence Pack.
7. **Simulation & Protection (Layers 3 & 5):** User runs Write-Safe Replay + Attack Lab → generates Migration Certificate / passes GitHub CI Gate → enables 5% Canary Rollout or Circuit Breaker auto-failover in the Proxy Router.

---

## 6. Business Model, Updated Pricing & Entitlements

### Target Buyer Personas
1. **AI / Platform Engineer:** *"Our agent got worse. Was it us or the model?"* → Gets a drift alarm with the root cause within the hour.
2. **Engineering Lead (Migrating):** *"Is the new model safe to switch to?"* → Gets a pass/fail Migration Certificate on real traffic before switching.
3. **Risk & Compliance:** *"Prove we monitor this after launch."* → Gets an immutable audit trail for EU AI Act post-market monitoring.

### Pricing Tiers (Updated & Locked)
| Tier | Price | Target Buyer | Included Capabilities |
| :--- | :--- | :--- | :--- |
| **Free** | **\$0 / mo** | Solo devs & evaluation | **1 monitored agent**, Flight Recorder + Behaviour Fingerprint, **7-day rolling history** (not a 7-day trial - free forever for 1 agent). |
| **Pro** | **\$99 / mo** | Startups & active AI builders | **Up to 5 agents**, **30-day history**, **24/7 Drift Alarm** (Workload Canaries + Slack/webhook alerts), **Replay Lab** (up to 500 replays/mo, Mock Ladder, Cost/Latency Forecast), **Migration Certificates**. |
| **Enterprise** | **Custom** | Production teams & regulated orgs | **Unlimited agents**, **365-day history**, **Attack Lab** (Injection & MCP Poisoning), **Statistical CI Gate**, **Circuit Breaker & Canary Rollout**, **Self-Host / VPC / Edge Redaction**, **EU AI Act Compliance Trail**, **Drift Network** access, **SSO / RBAC**. |
| **Migration Audit** | **\$5,000 – \$15,000** (one-off) | Teams on retiring models | Done-for-you Migration Certificate & Stack Bisect service; converts into Custom Enterprise contracts. |

### Technical Implementation of Monetization
* **Billing:** Stripe Subscriptions + Stripe Webhooks (`checkout.session.completed`, `customer.subscription.updated`, `invoice.payment_failed`) syncing `org.plan` (`free | pro | enterprise`).
* **Entitlement Gates:**
  * `POST /agents` checks `count(agents) < plan.max_agents` (`1` vs `5` vs `∞`).
  * Storage Reaper enforces `cassette_ttl_days` (`7` vs `30` vs `365`).
  * Canary Scheduler & Replay Worker check `plan.canaries_enabled`, `plan.monthly_replay_limit`, `plan.attack_lab_enabled`.
  * Proxy Router checks `plan.circuit_breaker_enabled`.
* **Unit Economics:** Because customers **BYOK** (pay their own LLM bills), Meridian's COGS is only compressed cassette storage + lightweight Python/Rust statistical compute (~\$1–\$3/mo per Pro user), yielding **~85%+ gross margins**.
* **PLG & Validation Funnel:**
  1. **Public AI Behaviour Weather Report / Model Change Index** (`meridian.dev/weather`): Runs hourly agent tasks against Claude, GPT, and Gemini and publishes a public weekly/live index of what changed at each provider (same playbook Gandalf used for Lakera) → converts devs into **Free** 1-line proxy users.
  2. **Upgrade Triggers:** Free → **\$99/mo Pro** (triggered by 2nd agent, 24/7 alarms, or >7-day history) → **Custom Enterprise** (triggered by Attack Lab, CI Gate, Circuit Breaker, or Compliance).
  3. **Early Validation:** Run **15–20 customer interviews** (*"Has your agent ever gotten worse without you changing anything?"*) and onboard **3 production design partners** for free in exchange for real-world feedback and baseline training data.

---

## 7. Competitive Landscape & Hard Judge Q&A

### Competitor Matrix & What We Adopt
* **Langfuse** (ClickHouse): OSS tracing/observability. *We adopt:* Open Cassette format + retention/self-host upsell. *We beat:* We detect silent drift, run replays, and prove root cause.
* **LangSmith** (LangChain): Tracing + LLM-judge evals. *We adopt:* Retention-based upsells + trace import compatibility. *We beat:* Language-agnostic 1-line proxy, action-based stats instead of noisy LLM judges.
* **Braintrust** (\$249/mo): Offline evals & playgrounds. *We adopt:* GitHub CI/CD workflow lock-in. *We beat:* \$99/mo Pro + Custom Enterprise pricing + 24/7 live provider drift monitoring.
* **Raindrop** (~\$299+/mo): Agent monitoring & replay. *We beat:* Catch silent *provider* changes (not just user changes), calibrated noise floor, visible Mock Fidelity Score, Write-Safety Guard, PII redaction, and Attack Lab - at a **3× lower entry price** (\$99/mo Pro vs. \$299+).
* **Arize / Phoenix**: OSS Phoenix + Enterprise Arize AX. *We adopt:* Enterprise RBAC, CI gates, compliance.
* **Kitaru** (OSS) & **EvalShift**: Replay mechanics without statistical rigor, noise floors, or drift network. *We adopt:* Import Kitaru traces.
* **ConeReplay** (\$5k–\$15k manual audits): *We adopt:* Automated Migration Certificate + high-ticket enterprise audit wedge.

### Key Judge Answers
* **Why won't OpenAI/Anthropic build this?** Conflict of interest (disclosed incidents only after outcry; OpenAI killed Evals Nov 2026) + **81%** of large enterprises run 3+ model families.
* **LLMs are random - how can replay mean anything?** A 2026 study showed a single run per test case recovered **0 of 457 confirmed behaviour changes** (and ~50% of reported changes were noise). Meridian solves this with Noise Floor Calibration + $N$ repeat runs ($\text{Pass}^k$) + paired statistical tests + e-values.
* **Can you prove the provider changed the model?** High-confidence statistical smoke alarm + portable Evidence Pack (transparent, not courtroom proof).
* **Isn't replay expensive?** BYOK + Logprob Canaries first + prompt caching + Sample-Size Planner + hard daily spend caps.
* **Isn't this just observability?** Observability tools tell you *what happened*; Meridian tells you *what changed, whether it's statistically real, why, and whether it's safe to ship*.
* **Why wouldn't teams build this in-house?** T-Mobile runs old and new versions side-by-side (proving the need), but calibrated noise floors, the 5-rung Mock Ladder, and the cross-customer Drift Network are hard to build in-house.

---

## 8. Winning Pitch, Live Demo & Key Parameters

### Key Parameters to Highlight
* **Proxy Overhead:** `< 5 ms` p99 (fail-open)
* **Time-to-Detect (TTD):** `< 60 min` (vs. AMD's 3 weeks / 6,852 sessions)
* **False-Alarm Rate:** `< 1%` (e-values + noise floor vs. 492 withdrawn alarms)
* **Gross Margin:** `~85%+` (BYOK model) | **Canary Cost:** `< \$0.01/hr` (logprob) / `~\$0.20–\$0.50/day` (Golden Set)
* **Write-Safety:** `0%` live mutating tool calls during replay

### The 3-Minute Pitch & Live Demo (March 2026 Incident Recreation)
1. **Hook:** Anthropic's March 2026 silent drop; AMD needed 6,852 sessions and 3 weeks to prove it.
2. **Demo:**
   * Coding agent runs normally → **Green Heartbeat** (`6.6 files read before editing`).
   * Quietly flip `thinking_effort` from `high` to `medium`.
   * Canary runs → **Red Drift Alarm (99.2% confidence)**: *"Files read dropped `6.6 → 2.0`, thinking length down `70%`. Stack Bisect proves: provider setting change, 0% your code."*
   * Click **Evidence Pack** + run **Write-Safe Replay** (showing Fidelity Score) + **Injection Splice** attack test.
3. **Close:** Neutrality + Drift Network moat + **\$0 / \$99 / Custom** BYOK SaaS.

---

## 9. 3-Person Team Ownership Split (Zero Overlap)

| Team Member | Domain Ownership | Key Deliverables |
| :--- | :--- | :--- |
| **Person 1 - Capture & Execution Plane** | **Layer 0 (Flight Recorder)** & **Layer 3 (Replay + Attack Lab)** | Async fail-open Proxy (`Python` / `FastAPI` / `httpx`) for OpenAI/Anthropic/Gemini, SSE streaming, Stack Snapshotter, PII Tokenizer, Open Cassette storage (`Postgres` + object store), Trace Importers, Replay Runner (Step-Locked, Free-Run, 5-Rung Mock Ladder, Stateful Overlay, Write-Safety Guard), Attack Injector (Injection Splice + MCP Poisoning). |
| **Person 2 - Intelligence, Stats & Root Cause** | **Layer 1 (Fingerprint)**, **Layer 2 (Drift Alarm)** & **Layer 4 (Root Cause)** | Action Fingerprint extractor (`NumPy` / `SciPy`), Coding-Agent Pack, Behaviour Rules + Auto-Rule Miner, Golden Set Picker, Noise Floor Calibrator, Twin-Sample & E-value Sentinel, `APScheduler` Canary runner, Logprob Canary, Route Compare, Stack Bisect, Counterfactual Blame, Evidence Pack generator, Drift Network aggregator. |
| **Person 3 - Control Plane, Ship Gate & Frontend** | **Layer 5 (Ship Gate & Protection)** + **Dashboard** + **Billing** | `Next.js` + `Tailwind` + `Recharts` Dashboard (8-Axis Radar Diff, Trajectory Diff, Replay Lab, Evidence Viewer, dark mode, keyboard shortcuts, mobile support), Alerting (Slack/PagerDuty/Webhooks), GitHub Action CI Gate, Circuit Breaker / Canary Routing rules, Stripe Billing & Entitlements, Auth/RBAC, Public **AI Behaviour Weather Report / Model Change Index**, `Docker` deployment. |
