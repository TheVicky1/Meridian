# Welcome to the Meridian Wiki

**The black box recorder, behaviour fingerprint, and statistical smoke detector for AI agents.**  
*Autonomy without a record is just hope. `detect · replay · prove`*

---

## Executive Overview

Modern AI agents do not just chat - they **execute real-world actions**: issuing refunds, editing production code, querying databases, and sending external emails. When an AI provider silently alters model weights, `thinking_effort`, safety filters, or backend routing - or when your own team ships a subtle prompt/tool regression - **words vary every run, so text-based evaluations miss it**.

**Meridian** solves this by treating agent reliability like aviation telemetry:
1. **Capture everything** via a language-agnostic, `<5ms` fail-open proxy (**Layer 0**).
2. **Fingerprint actions, not words** using deterministic behavioural vectors and 8-axis Radar diffs (**Layer 1**).
3. **Detect silent provider drift 24/7** using calibrated Noise Floors, Energy-Distance permutation tests, sequential E-values, and Benjamini-Hochberg FDR (**Layer 2**).
4. **Simulate changes safely before shipping** with a Write-Safe 5-Rung Mock Ladder, $\text{Pass}^k$ repeat runs, and Prompt-Injection Attack Lab (**Layer 3**).
5. **Prove exact root cause in minutes** via Stack Bisect and HMAC-signed Evidence Packs (**Layer 4**).
6. **Protect live production traffic** with Statistical GitHub CI Gates, Migration Certificates, and an automated Circuit Breaker (**Layer 5**).

---

## Verified Industry Evidence

| Metric / Incident | What Happened | Source |
| :--- | :--- | :--- |
| **45% / 4%** | **45%** of teams say an agent passed evals then failed in front of customers; only **4%** trust automated evals alone | Industry Survey |
| **81%** | of large enterprises run **3+ model families** (up from 68%), requiring a neutral third-party check | Enterprise Data |
| **57% / 89% / 37%** | **57%** run agents in prod and **89%** trace them, yet only **37%** check quality on live traffic | *LangChain 2025* |
| **Mar-Apr 2026 (AMD)** | AMD mined **6,852 sessions** (**234,760 tool invocations**) to prove Claude Code file reads dropped **6.6 -> 2.0**, 21 days before postmortem | *AMD / Anthropic* |
| **Jul 2023 (Stanford)** | GPT-4 prime-number accuracy fell **97.6% -> 2.4%** under the same model name | *Stanford / Berkeley* |
| **\$4.95B (42% CAGR)** | Projected agentic AI observability market by 2032; **40%+** of agentic projects scrapped by 2027 over weak risk controls | *MarketsandMarkets / Gartner* |

---

## Complete Wiki Index

### Architecture & System Design
* **[Architectural Decisions & Tradeoffs (ADRs)](Architectural-Decisions-and-Tradeoffs)** - *Why* we chose a 1-line proxy, action fingerprints, Postgres 16 JSONB, Dual-Key Vault, and Energy-Distance + E-values
* **[System Architecture & Data Model](System-Architecture-and-Data-Model)** - Topology, Dual-Key sequence diagram, 10-table PostgreSQL ER diagram, Open Cassette `v1.0`, and API contracts
* **[Tackling Hard Complexities](Tackling-Hard-Complexities)** - How we solve SSE delta reassembly, Luhn-safe PII scrubbing, stateful mocks, `O(N^2)` permutation speedups, and cross-provider failover

### Core Engines (Layers 0-5)
* **[Quickstart & Integration](Quickstart-and-Integration)** - 60-second proxy setup, tracing headers, BYOK vault, and trace importers
* **[The 6 Layers & Modules (A-G)](The-6-Layers-and-Modules)** - Exhaustive reference for all 37 product capabilities (`A1-G5`)
* **[Statistical Drift Detection](Statistical-Drift-Detection)** - Noise Floor Calibration, Energy Distance, Vovk-Wang E-values, BH-FDR, and Drift Network
* **[Replay, Attack Lab & Root Cause](Replay-Attack-and-Root-Cause)** - 5-Rung Mock Ladder, Write-Safety Guard, $\text{Pass}^k$, Injection Splice, MCP Poisoning, and Stack Bisect

### Security, Business & Future
* **[Security, Privacy & Compliance](Security-Privacy-and-Compliance)** - Dual-Key isolation, AES-256-GCM vault, bounded buffers, EU AI Act `audit_logs`, and TTL Reaper
* **[Business Model & Competitive Moat](Business-Model-and-Competitive-Moat)** - `Free ($0) / Pro ($99/mo) / Enterprise (Custom)` + `$5k-$15k` Audits, BYOK ~85%+ margins, and competitor teardown
* **[Future Expansion & Roadmap](Future-Expansion-and-Roadmap)** - 2027+ expansion: Auto-Protect, Model Change Index, VPC Sidecar, Hot/Cold Parquet Tiering, and Framework Hooks
* **[Engineering & Testing Guide](Contributing-and-Engineering-Guide)** - 2-engineer split (`Vicky` & `Abhinav`), local setup, `37/37` pytest verification, and GitHub Actions CI
