<div id="top"></div>

<div align="center">

<img src="assets/meridian-logo.png" alt="Meridian Logo" width="420" />

# Meridian

**The black box recorder for the age of AI agents.**  
*Autonomy without a record is just hope. · `detect · replay · prove`*

<br />

[![Goa Buildathon 2027](https://img.shields.io/badge/Goa_Buildathon_2027-Open_Innovation-F5E614.svg?style=for-the-badge)](https://github.com/TheVicky1/Meridian)
[![License: All Rights Reserved](https://img.shields.io/badge/License-All_Rights_Reserved-050505.svg?style=for-the-badge)](LICENSE)
[![Status](https://img.shields.io/badge/Status-Architecture_%26_Blueprint_Locked-0e8a16.svg?style=for-the-badge)](PROJECT_CONTEXT.md)
[![Python](https://img.shields.io/badge/Python-3.12-050505.svg?style=for-the-badge&logo=python&logoColor=3776AB)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-Proxy_%26_API-050505.svg?style=for-the-badge&logo=fastapi&logoColor=009688)](https://fastapi.tiangolo.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-050505.svg?style=for-the-badge&logo=postgresql&logoColor=4169E1)](https://www.postgresql.org/)
[![NumPy & SciPy](https://img.shields.io/badge/NumPy_%26_SciPy-Drift_Stats-050505.svg?style=for-the-badge&logo=scipy&logoColor=8CAAE6)](https://scipy.org/)
[![Next.js](https://img.shields.io/badge/Next.js-Dashboard-050505.svg?style=for-the-badge&logo=next.js&logoColor=white)](https://nextjs.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-UI-050505.svg?style=for-the-badge&logo=tailwindcss&logoColor=38BDF8)](https://tailwindcss.com/)
[![OpenTelemetry](https://img.shields.io/badge/OpenTelemetry-GenAI_Schema-050505.svg?style=for-the-badge&logo=opentelemetry&logoColor=F5A800)](https://opentelemetry.io/)
[![Docker](https://img.shields.io/badge/Docker-Self--Host_%26_Cloud-050505.svg?style=for-the-badge&logo=docker&logoColor=2496ED)](https://www.docker.com/)

<br />

> 📦 **Repository**: **[https://github.com/TheVicky1/Meridian](https://github.com/TheVicky1/Meridian)**  
> 📖 **Full Context & Blueprint**: **[PROJECT_CONTEXT.md](PROJECT_CONTEXT.md)** · **[ARCHITECTURE.md](ARCHITECTURE.md)**

<br />

[About](#about) · [The Problem](#the-problem) · [The 6 Layers](#the-6-layers) · [Architecture & System Design](#architecture--system-design) · [Operational User Flow](#operational-user-flow) · [Business Model](#business-model) · [Current Work & Roadmap](#current-work--roadmap) · [Documentation](#documentation)

</div>

---

<div align="center">
  <h2>About</h2>
</div>

Companies running AI agents in production - issuing refunds, editing code, sending emails, and calling APIs - cannot tell when their agent's behaviour silently changes. Whether **your team** changed a prompt/tool, or the **AI provider** silently changed model weights, `thinking_effort`, safety filters, or routing underneath you, you don't find out until customers complain or money is lost.

**Words vary every run. Actions don't.**

**Meridian** is a neutral, open-source-powered **flight recorder, behaviour fingerprint, and statistical smoke detector** for AI agents. Change **one URL** (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / Gemini base URL) with zero SDK lock-in. Meridian records every session as an Open Cassette, learns your agent's behavioural heartbeat, runs 24/7 calibrated statistical canaries, pinpoints exact root causes via Stack Bisect, and protects production traffic with write-safe replays, attack simulations, and an automated Circuit Breaker.

### Core Design Principles

1. **Actions Over Words**: Grading LLM text is noisy because wording changes every run. Meridian fingerprints *actions* - tool call order, read-before-write ratios, step counts, thinking length, refusals, cost, and latency.
2. **Inline Speed, Async Intelligence**: Only the `<5ms` fail-open passthrough proxy and Circuit Breaker router touch live user traffic. All fingerprinting, statistical testing, replays, and bisecting happen out-of-band.
3. **Calibrated Statistics, Zero Guesswork**: Every alarm is calibrated against the model's own empirical **Noise Floor** and guarded by **Twin-Sample Permutation / Energy-Distance tests**, **sequential e-values**, and **Benjamini-Hochberg FDR** control.
4. **Write-Safety by Default**: Mutating tools (`issue_refund`, `send_email`, `delete_file`, `charge_card`) are strictly blocked during replay - resolved via a transparent **5-Rung Mock Ladder** with a visible **Fidelity Score**.
5. **Neutrality & Data Moat**: Never owned by an AI lab or gateway. Anonymized numeric drift signals across customers power the **Drift Network** (*"Downdetector for AI Behaviour"*).

---

<div align="center">
  <h2>The Problem</h2>
</div>

### Your Agent Changed. Your Customers Noticed First.

| Stat | Evidence & Market Reality | Source |
| :--- | :--- | :--- |
| **45%** | of teams say an AI agent **passed their evals, then failed in front of customers** | Industry Survey |
| **4%** | trust automated evaluation on its own | Industry Survey |
| **81%** | of large enterprises run **3+ model families** (up from 68%) | Enterprise Data |
| **57% / 89% / 37%** | run agents in prod (`57%`) and trace them (`89%`), yet only `37%` check quality on live traffic | *LangChain State of Agent Engineering 2025* |
| **40% → 40%+** | of enterprise apps get AI agents by end of 2026 (`<5%` prior); `40%+` scrapped by 2027 over weak risk controls | *Gartner* |
| **\$4.95B** | agentic AI observability market by 2032 (**42% CAGR**) | *MarketsandMarkets* |

### Even the AI Labs Miss It. Every Time, Users Caught It First.

| Date | Incident | What Happened |
| :--- | :--- | :--- |
| **Jul 2023** | **Stanford · Berkeley** | *"Same GPT-4 name, very different model"* - Prime-number accuracy fell **97.6% → 2.4%** between March and June. |
| **Apr 2025** | **OpenAI** | GPT-4o update rolled back after **4 days** due to sycophancy. OpenAI: *"our offline evaluations generally looked good."* |
| **Aug–Sep 2025** | **Anthropic** | Three infra bugs caused a month of degradation across API, Bedrock & Vertex - hitting up to **16% of Sonnet 4 requests**. |
| **Mar–Apr 2026** | **Anthropic · AMD** | *"Claude Code got lazier."* An AMD AI director mined **6,852 sessions** (**234,760 tool invocations**): file reads per edit fell **6.6 → 2.0** (`Read %`: 46.5% → 31.0%, `Edit %`: 7.1% → 15.4%). Postmortem came **21 days later**. |

---

<div align="center">
  <h2>The 6 Layers</h2>
</div>

> **Mental Model:** Meridian is **not** a swarm of AI agents. Its **Layers (`0–5`)** / **Modules (`A–G`)** are deterministic software, proxy routing, and statistical engines monitoring *your* AI agents.

| Layer | Module | Role | Key Capabilities |
| :--- | :--- | :--- | :--- |
| **Layer 0** | `Module A` · **Flight Recorder** | *Any Language Capture* | One-line proxy (`OpenAI` / `Anthropic` / `Gemini`), SSE streaming, attachment hashing, **Stack Snapshot** (`model`, `provider`, `region`, `effort`, prompt/tool hashes), consistent PII tokenization (`<<EMAIL_01>>`), **Open Cassette v1.0** format, Langfuse/LangSmith/Braintrust/Phoenix/Kitaru/OTel importers, **Golden Set Picker**. |
| **Layer 1** | `Module B` · **Behaviour Fingerprint** | *The Core* | **Action Fingerprint** vector, **8-Axis Radar Diff** (`File reads per edit`, `Thinking length`, `Tests run before done`, `Checks before write actions`, `Steps per task`, `Cost per task`, `Refusal rate`, `Latency`), **Coding-Agent Pack**, manual & auto-mined **Behaviour Rules**, **Model Identity Check** (~8 probes, >95% accuracy). |
| **Layer 2** | `Module C` · **Drift Alarm** | *Always-On 24/7* | Hourly **Workload Canaries**, **Noise Floor Calibration**, **Twin-Sample Permutation / Energy-Distance test**, **E-value Sentinel**, **BH-FDR** control, **Logprob Canary** (`< $0.01/hr`), **Provider Route Compare** (API/Bedrock/Vertex/OpenRouter), **Deprecation Radar**, **Breaking-Change Watcher**, **Cross-Customer Drift Network**. |
| **Layer 3** | `Modules D & E` · **Replay & Attack Lab** | *Before Any Change* | **Step-Locked** & **Free-Run** replay + **First Divergence**, **5-Rung Mock Ladder** (`Exact → Normalized → Nearest → Simulated → Stop`) with **Fidelity Score**, **Stateful Mock Overlay**, **Write-Safety Guard**, **$\text{Pass}^k$** repeat runs, **Semantic Trajectory Diff**, **Cost/Latency Forecast**, **What-If Grid**, **Injection Splice** & **MCP Poisoning**. |
| **Layer 4** | `Module F` · **Root Cause & Evidence** | *After an Alarm* | **First-Bad-Date** binary search, **First-Divergence Pinpoint**, **Stack Bisect** percentage attribution (e.g. `effort 91% | model 5% | prompt 2% | tools 2%`), **Counterfactual Blame**, signed JSON/PDF **Evidence Pack**, plain-English report. |
| **Layer 5** | `Module G` · **Ship Gate & Auto-Protect** | *Production Guard* | **Migration Certificate** (Go/No-Go), **Statistical CI Gate** (GitHub Action), **5% Shadow/Canary Rollout**, **Circuit Breaker** auto-failover to backup route/model, **EU AI Act Compliance Trail**. |

---

<div align="center">
  <h2>Architecture & System Design</h2>
</div>

*"Proxy in, statistics out. Every part runs on open-source tools and a laptop."*

### 1. System Topology (Inline vs. Out-of-Band)

```mermaid
flowchart LR
    Agent["Customer AI Agent<br/>(Codex / Refund Bot / Custom)"] -->|"Live Traffic<br/>OPENAI_BASE_URL"| Proxy["Meridian Proxy<br/>(FastAPI + httpx)<br/>< 5ms Fail-Open + Circuit Breaker"]
    Proxy -->|"Forward TLS Stream"| Providers["LLM Providers<br/>(Anthropic / OpenAI / Gemini / Bedrock / Vertex)"]
    Proxy -.->|"Async Tee (Out-of-Band)"| Ingest["Ingestion & PII Scrubber<br/>(Session Stitcher + Stack Snapshot)"]
    Ingest --> DB[("PostgreSQL 16<br/>Open Cassettes + Fingerprints + Ledger")]
    DB --> FP["Fingerprint Engine<br/>(NumPy / SciPy + Rules)"]
    FP --> Drift["Drift & Canary Engine<br/>(APScheduler + Twin-Sample + E-Values + FDR)"]
    Drift -->|"Hourly Tests (BYOK Vault)"| Providers
    DB --> Replay["Replay & Attack Lab<br/>(5-Rung Mock Ladder + Write Guard + Bisect)"]
    Replay -->|"Safe Simulated Runs"| Providers
    Drift --> Outputs["Outputs<br/>(Next.js + Recharts Dashboard, Slack/PagerDuty,<br/>Evidence Pack, GitHub CI Gate)"]
    Drift -.->|"Anonymized Numeric Deltas Only"| Network["Global Drift Network<br/>(Model Change Index)"]
```

### 2. Dual-Key Security & Request Lifecycle

Meridian separates **live production traffic** from **background canary/replay jobs** so live API keys never touch persistent storage:

```mermaid
sequenceDiagram
    autonumber
    participant App as Customer Agent
    participant Proxy as Meridian Proxy (Layer 0/5)
    participant LLM as Upstream Provider
    participant Worker as Async Workers (Layers 1–4)

    Note over App,LLM: INLINE PATH (< 5ms overhead, Fail-Open)
    App->>Proxy: POST /a/{agent_id}/openai/v1/chat/completions (Bearer sk-live)
    Proxy->>Proxy: Check Layer 5 Circuit Breaker / Canary Rollout %
    Proxy->>LLM: Forward request + Bearer sk-live (in-memory only)
    LLM-->>Proxy: SSE Stream chunks
    Proxy-->>App: Stream response immediately (never blocks on DB)

    Note over Proxy,Worker: OUT-OF-BAND PATH (Background)
    Proxy-)Worker: Tee completed trace (no live API key stored)
    Worker->>Worker: Stitch session, scrub PII (<<EMAIL_1>>), stamp Stack Snapshot
    Worker->>Worker: Save Open Cassette v1.0 & extract 8-axis Action Fingerprint
    Worker->>LLM: Hourly Canary / Replay (uses Encrypted BYOK Vault + daily spend cap)
    Worker->>Worker: Run Twin-Sample + E-value + FDR → Alert / Stack Bisect / Evidence Pack
```

### 3. Data Model & Open Cassette Design

* **PostgreSQL 16 Core Tables:**
  * `organizations` - Stripe `plan` (`free | pro | enterprise`), `retention_days` (`7 | 30 | 365`), `max_agents`, `monthly_replay_limit`.
  * `agents` - `ingestion_token_hash`, `circuit_breaker_state`, `fallback_route`, `canary_rollout_pct`, `max_daily_canary_spend_usd`.
  * `encrypted_provider_keys` - AES-256-GCM / KMS envelope-encrypted BYOK keys for background canaries & replays only.
  * `sessions` - `stack_snapshot` JSONB, `cassette` (Open Cassette `v1.0`), `is_golden`, `expires_at` (enforced by TTL reaper).
  * `fingerprints` - Normalized 8-axis vector, Coding-Agent Pack metrics, and `rule_violations`.
  * `behaviour_rules` - Manual & auto-mined invariants (`precedes`, allowlists).
  * `drift_alarms` - `severity`, `confidence_pct`, `p_value`, `e_value`, `radar_diff`, `bisect_attribution`, `evidence_pack`.
  * `replay_jobs` - `mode` (`step_locked | free_run | what_if_grid | attack_splice | bisect`), `pass_k_rate`, `avg_fidelity_score`, cost/latency deltas.
  * `usage_ledger` & `audit_logs` - Daily canary spend cap enforcement, monthly replay metering, and immutable EU AI Act compliance trail.

---

<div align="center">
  <h2>Operational User Flow</h2>
</div>

1. **Register (`< 60s`):** Create an agent (`ag_9f2a...`) to receive an ingestion token (`mrd_live_xxx`) and Proxy Base URL.
2. **Connect Dual-Key Setup:**
   * *Live Traffic:* Change 1 env var (`OPENAI_BASE_URL`) - live `sk-...` key stays in memory only.
   * *Background Jobs:* Add a rate-limited BYOK key to the encrypted vault with a hard daily spend cap (e.g., `\$2/day`).
3. **Capture & Baseline:** Meridian tees live traffic, scrubs PII consistently, saves Open Cassettes, extracts Action Fingerprints, picks a **Golden Set** (20–50 sessions), and runs **Noise Floor Calibration**.
4. **24/7 Watchdog:** Hourly Logprob Canaries + Workload Canaries run Twin-Sample + E-value tests; global shifts trigger the **Drift Network**.
5. **Root Cause Investigation:** **First-Bad-Date** + **Stack Bisect** isolate whether the shift came from your code or the provider, generating a signed **Evidence Pack**.
6. **Pre-Flight Replay & Attack Lab:** Run **Write-Safe Replays** (5-Rung Mock Ladder + $\text{Pass}^k$) and **Injection Splice** tests before shipping changes.
7. **Ship Gate & Circuit Breaker:** Enforce **GitHub CI Gates**, generate **Migration Certificates**, and enable automatic **Circuit Breaker** failover in the proxy.

---

<div align="center">
  <h2>Business Model</h2>
</div>

### Pricing & Entitlements (BYOK High-Margin SaaS)

| Tier | Price | Target Buyer | Included Capabilities |
| :--- | :--- | :--- | :--- |
| **Free** | **\$0 / mo** | Solo devs & evaluation | **1 monitored agent**, Flight Recorder + Behaviour Fingerprint, **7-day rolling history** (free forever). |
| **Pro** | **\$99 / mo** | Startups & active AI builders | **Up to 5 agents**, **30-day history**, **24/7 Drift Alarm** (Workload Canaries + Slack/webhook alerts), **Replay Lab** (500 replays/mo, Mock Ladder, Cost/Latency Forecast), **Migration Certificates**. |
| **Enterprise** | **Custom** | Production teams & regulated orgs | **Unlimited agents**, **365-day history**, **Attack Lab** (Injection & MCP Poisoning), **Statistical CI Gate**, **Circuit Breaker & Canary Rollout**, **Self-Host / VPC / Edge Redaction**, **EU AI Act Compliance Trail**, **Drift Network** access, **SSO / RBAC**. |
| **Migration Audit** | **\$5k – \$15k** | Teams on retiring models | White-glove Migration Certificate & Stack Bisect service; converts into Enterprise contracts. |

* **Unit Economics:** Because customers **BYOK** (bring their own LLM API keys), Meridian's COGS is only compressed storage + lightweight Python statistical compute (`~$1–$3/mo` per Pro user), yielding **~85%+ gross margins**.
* **3× Lower Entry Price:** Underprices Raindrop (`~$299+/mo`) and Braintrust (`$249/mo`) at `$99/mo` while adding calibrated statistics, write-safety, and cross-customer drift intelligence.

---

<div align="center">
  <h2>Current Work & Roadmap</h2>
</div>

### Repository & Team Ownership (3-Engineer Split)

We have completed full product specification, system architecture, database schema design, and statistical pipeline design. Active implementation is organized across three parallel tracks:

| Engineer | Domain | Monorepo Scope |
| :--- | :--- | :--- |
| **Person 1 - Capture & Execution Plane** | **Layer 0** & **Layer 3** | `apps/proxy` (FastAPI + `httpx` fail-open SSE proxy, Circuit Breaker), `apps/worker/ingestion` (PII scrubber, session stitcher, OTel/importers), `apps/worker/replay` (5-Rung Mock Ladder, Stateful Overlay, Write-Safety Guard, Attack Lab). |
| **Person 2 - Intelligence, Stats & Root Cause** | **Layers 1, 2 & 4** | `apps/worker/fingerprint` (`NumPy` Action Vector, Coding-Agent Pack, Auto-Rule Miner), `apps/worker/drift` (`APScheduler` canaries, Noise Floor, Twin-Sample/E-value/BH-FDR, Drift Network), `apps/worker/root_cause` (Stack Bisect, Counterfactual Blame, Evidence Pack). |
| **Person 3 - Control Plane, Ship Gate & Web** | **Layer 5**, **UI & Billing** | [`marketing_page/`](marketing_page/marketing_page.md) (public landing site, interactive clicker demo, *"Enter the Explorer"* CTA), `apps/api` (Control Plane REST API, Stripe entitlements, Auth/RBAC), `apps/web` (`Next.js` + `Tailwind` + `Recharts` 8-axis Radar Diff, Trajectory Diff, Dark Mode, Public **AI Behaviour Weather Report / Model Change Index**), `.github/actions/meridian-gate`, `docker-compose.yml`. |

### Target Key Parameters
* **Proxy Overhead:** `< 5 ms` p99 (fail-open) · **Time-to-Detect:** `< 60 min` (vs. AMD's 3 weeks / 6,852 sessions)
* **False-Alarm Rate:** `< 1%` (vs. 492 withdrawn alarms) · **Live Write Risk in Replay:** `0%` (Write-Safety Guard)

---

<div align="center">
  <h2>Documentation</h2>
</div>

| Document | Description |
| :--- | :--- |
| 📘 [**Project Context & Product Blueprint**](PROJECT_CONTEXT.md) | Complete problem statement, 6-layer spec (`A1–G5`), user flow, business model, competitor matrix, and pitch |
| 🏗️ [**System Architecture & Schema**](ARCHITECTURE.md) | Tech stack, topology diagrams, Open Cassette `v1.0` schema, PostgreSQL DDL, API contracts, and monorepo structure |
| 🗺️ [**Production Roadmap**](ROADMAP.md) | Merge-conflict-free 2-engineer build plan (Vicky & Abhinav), phase-by-phase deliverables, and GitHub issue tracker |

---

<div align="center">
  <h2>License</h2>
</div>

**Proprietary - All Rights Reserved.** Copyright © 2026–2027 Meridian. Unauthorized copying, redistribution, modification, or commercial/competing use is strictly prohibited. See [LICENSE](LICENSE) for full terms.

---

<div align="center">

**detect · replay · prove**

[⬆ Back to top](#top)

</div>
