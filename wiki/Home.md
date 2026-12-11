# Welcome to the Meridian Wiki

**The black box recorder, behaviour fingerprint, and statistical smoke detector for AI agents.**  
*Autonomy without a record is just hope. `detect · replay · prove`*

---

## Why Meridian Exists

Companies running AI agents in production (issuing refunds, editing code, sending emails, calling APIs) cannot tell when their agent's behaviour silently changes - whether **their team** changed a prompt or tool, or the **AI provider** silently changed weights, `thinking_effort`, safety filters, or routing underneath them - until customers complain.

* **45%** of teams say an AI agent passed evals, then failed in front of customers.
* **4%** trust automated evaluation on its own.
* **81%** of large enterprises run **3+ model families**, requiring a neutral cross-provider check.
* **March-April 2026 (AMD & Anthropic):** An AMD AI director mined **6,852 sessions** (**234,760 tool invocations**) to prove Claude Code's file reads per edit dropped **6.6 -> 2.0**, 21 days before the postmortem.

**Meridian catches silent behaviour drift in minutes instead of weeks** by measuring **what agents do** (tool order, steps, file reads, thinking length, refusals, cost, latency) rather than noisy text outputs.

---

## Explore the Documentation

| Guide | What You Will Learn |
| :--- | :--- |
| **[Quickstart & Integration](Quickstart-and-Integration)** | 1-line proxy setup (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / Gemini), Dual-Key security, and trace importers |
| **[The 6 Layers & Modules (A-G)](The-6-Layers-and-Modules)** | Flight Recorder, Behaviour Fingerprint, Drift Alarm, Replay Lab, Attack Lab, Stack Bisect, and Circuit Breaker |
| **[System Architecture & Data Model](System-Architecture-and-Data-Model)** | Inline (`<5ms` fail-open) vs. Out-of-Band topology, Open Cassette `v1.0`, PostgreSQL 16 DDL, and API contracts |
| **[Statistical Drift Detection](Statistical-Drift-Detection)** | Noise Floor Calibration, Energy-Distance Permutation, E-values, Benjamini-Hochberg FDR, and the Drift Network |
| **[Security, Privacy & Compliance](Security-Privacy-and-Compliance)** | Consistent PII scrubbing, BYOK AES-256-GCM vault, Write-Safety Guard, spend caps, and EU AI Act `audit_logs` |
| **[Pricing & Competitive Comparison](Pricing-and-Competitive-Comparison)** | `Free ($0) / Pro ($99/mo) / Enterprise (Custom)` BYOK economics and comparison vs. Langfuse, LangSmith, Braintrust, Raindrop |
| **[Engineering & Testing Guide](Contributing-and-Engineering-Guide)** | 2-engineer merge-conflict-free split (`Vicky` & `Abhinav`), local PowerShell setup, and `37/37` pytest suite |

---

## Core Links
* **Repository:** [github.com/TheVicky1/Meridian](https://github.com/TheVicky1/Meridian)
* **Issue Tracker:** [Queued Roadmap Issues](https://github.com/TheVicky1/Meridian/issues)
* **License:** Proprietary - All Rights Reserved ([LICENSE](https://github.com/TheVicky1/Meridian/blob/main/LICENSE))
