<div id="top"></div>

<p align="center">
  <img src="https://raw.githubusercontent.com/TheVicky1/Meridian/main/assets/meridian-logo.png" alt="Meridian Logo - Black Box Recorder for AI Agents" width="380" />
</p>

<p align="center">
  <strong>The Black Box Recorder &amp; Statistical Smoke Detector for AI Agents.</strong><br />
  <em>Autonomy without a record is just hope. · <code>detect · replay · prove</code></em>
</p>

<p align="center">
  <a href="https://github.com/TheVicky1/Meridian/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/TheVicky1/Meridian/ci.yml?style=for-the-badge&logo=githubactions&logoColor=white&label=CI" alt="CI" /></a>
  <a href="https://github.com/TheVicky1/Meridian/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-All_Rights_Reserved-050505.svg?style=for-the-badge" alt="License" /></a>
  <a href="https://github.com/TheVicky1/Meridian"><img src="https://img.shields.io/badge/Goa_Buildathon_2027-Open_Innovation-F5E614.svg?style=for-the-badge" alt="Goa Buildathon 2027" /></a>
  <a href="11-Contributing-and-Engineering-Guide"><img src="https://img.shields.io/badge/Tests-37%2F37_Passing-0e8a16.svg?style=for-the-badge" alt="37/37 Passing" /></a>
  <br />
  <a href="https://www.python.org/"><img src="https://img.shields.io/badge/Python-3.12-050505.svg?style=for-the-badge&logo=python&logoColor=3776AB" alt="Python 3.12" /></a>
  <a href="https://fastapi.tiangolo.com/"><img src="https://img.shields.io/badge/FastAPI-Proxy_%26_API-050505.svg?style=for-the-badge&logo=fastapi&logoColor=009688" alt="FastAPI" /></a>
  <a href="https://www.postgresql.org/"><img src="https://img.shields.io/badge/PostgreSQL-16-050505.svg?style=for-the-badge&logo=postgresql&logoColor=4169E1" alt="PostgreSQL 16" /></a>
  <a href="https://scipy.org/"><img src="https://img.shields.io/badge/NumPy_%26_SciPy-Drift_Stats-050505.svg?style=for-the-badge&logo=scipy&logoColor=8CAAE6" alt="NumPy and SciPy" /></a>
  <a href="https://nextjs.org/"><img src="https://img.shields.io/badge/Next.js-Dashboard-050505.svg?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js" /></a>
  <a href="https://opentelemetry.io/"><img src="https://img.shields.io/badge/OpenTelemetry-GenAI_Schema-050505.svg?style=for-the-badge&logo=opentelemetry&logoColor=F5A800" alt="OpenTelemetry" /></a>
  <a href="https://www.docker.com/"><img src="https://img.shields.io/badge/Docker-Self--Host_%26_Cloud-050505.svg?style=for-the-badge&logo=docker&logoColor=2496ED" alt="Docker" /></a>
</p>

<p align="center">
  <a href="01-Quickstart-and-Integration"><strong>Quickstart</strong></a> ·
  <a href="02-The-6-Layers-and-Modules">6 Layers (A-G)</a> ·
  <a href="03-System-Architecture-and-Data-Model">Architecture</a> ·
  <a href="04-Architectural-Decisions-and-Tradeoffs">ADRs</a> ·
  <a href="05-Tackling-Hard-Complexities">Complexities</a> ·
  <a href="09-Business-Model-and-Competitive-Moat">Business Model</a> ·
  <a href="10-Future-Expansion-and-Roadmap">Future Expansion</a> ·
  <a href="12-FAQ">FAQ</a>
</p>

---

## What is Meridian?

**Meridian** is a neutral, open-source-powered **flight recorder, behaviour fingerprint, and statistical smoke detector** for production AI agents. Built with **Python 3.12, FastAPI, `httpx`, PostgreSQL 16, NumPy, SciPy, APScheduler, Next.js, Tailwind CSS, Recharts, OpenTelemetry, and Docker**, Meridian lets any engineering team change **one URL** (`OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` / Gemini base URL) with zero SDK lock-in to capture every session, learn normal action patterns, catch silent provider drift in minutes, and protect live traffic.

> *"Your agent changed. Your customers noticed first."*  
> **Words vary every run. Actions don't.** Instead of grading unpredictable LLM prose with another LLM, Meridian fingerprints **what agents do** (tool call order, files read before editing, thinking length, refusals, cost, latency).

```mermaid
graph TD
    A[Customer Agent Traffic via 1-Line Proxy] --> B[Layer 0: Open Cassette + Stack Snapshot]
    B --> C[Layer 1: 8-Axis Action Fingerprint + Rules]
    C --> D{Layer 2: Calibrated Drift Alarm}
    D -->|Normal Variance| E[Green Heartbeat + Baseline History]
    D -->|Shift Above Noise Floor + E-Value| F[Layer 3 & 4: Write-Safe Replay + Stack Bisect + Evidence Pack]
    F -->|Critical Production Drift| G[Layer 5: Circuit Breaker Failover + CI Gate]
```

---

## Why Meridian?

| Plain Observability & Replay Tools | Meridian (6-Layer Platform) |
| :--- | :--- |
| Only runs when *you* decide to test a prompt change | **24/7 Hourly Workload & Logprob Canaries** catch silent *provider* changes automatically |
| Grades noisy prose with another LLM-as-a-judge | **Deterministic Action Fingerprints** (tool order, read-before-write, thinking length) |
| Uses arbitrary thresholds causing false alarms (492 withdrawn) | **Noise Floor + Energy Distance + Sequential E-Values + BH-FDR** (`<1%` false-alarm rate) |
| Invents missing tool answers silently or calls live write tools | **5-Rung Mock Ladder** with visible **Fidelity Score** + strict **Write-Safety Guard** |
| Owned by AI labs or gateways (conflict of interest) | **Neutral by Design** + **Cross-Customer Drift Network** (*Downdetector for AI Behaviour*) |

---

## Verified Industry Evidence

| Stat / Incident | Real-World Impact |
| :--- | :--- |
| **45% / 4%** | **45%** of teams say an AI agent passed evals then failed in front of customers; only **4%** trust automated evals alone |
| **81%** | of large enterprises run **3+ model families** (up from 68%), requiring a neutral cross-provider check |
| **57% / 89% / 37%** | **57%** run agents in prod and **89%** trace them, yet only **37%** check quality on live traffic (*LangChain 2025*) |
| **Mar-Apr 2026 (AMD)** | AMD mined **6,852 sessions** (**234,760 tool invocations**) to prove Claude Code file reads fell **6.6 -> 2.0**, 21 days before postmortem |
| **\$4.95B (42% CAGR)** | Agentic AI observability market by 2032 (*MarketsandMarkets*); **40%+** of agentic projects scrapped by 2027 (*Gartner*) |

---

## Complete Wiki Index

| # | Guide | Coverage |
| :--- | :--- | :--- |
| **01** | **[Quickstart & Integration](01-Quickstart-and-Integration)** | 1-line proxy setup, tracing headers, BYOK vault, and Langfuse/LangSmith/OTel importers |
| **02** | **[The 6 Layers & Modules (A-G)](02-The-6-Layers-and-Modules)** | Complete breakdown of all 37 capabilities across Layers 0-5 (`A1-G5`) |
| **03** | **[System Architecture & Data Model](03-System-Architecture-and-Data-Model)** | Topology, Dual-Key sequence diagram, 10-table Postgres ER diagram, Open Cassette `v1.0`, API contracts |
| **04** | **[Architectural Decisions & Tradeoffs](04-Architectural-Decisions-and-Tradeoffs)** | *Why* we chose proxy vs. SDK, actions vs. LLM-judge, `<5ms` inline vs. async, Postgres 16 `JSONB` |
| **05** | **[Tackling Hard Complexities](05-Tackling-Hard-Complexities)** | SSE delta reassembly, bounded buffers, Luhn-safe PII scrubbing, stateful mocks, $O(N^2)$ permutation speedup |
| **06** | **[Statistical Drift Detection](06-Statistical-Drift-Detection)** | Noise Floor Calibration, Energy Distance, Vovk-Wang E-values, BH-FDR, and Drift Network |
| **07** | **[Replay, Attack Lab & Root Cause](07-Replay-Attack-and-Root-Cause)** | 5-Rung Mock Ladder, Write-Safety Guard, $\text{Pass}^k$, Injection Splice, MCP Poisoning, Stack Bisect |
| **08** | **[Security, Privacy & Compliance](08-Security-Privacy-and-Compliance)** | Dual-Key isolation, AES-256-GCM vault, spend guardrails, EU AI Act `audit_logs`, TTL Reaper |
| **09** | **[Business Model & Competitive Moat](09-Business-Model-and-Competitive-Moat)** | `Free ($0) / Pro ($99/mo) / Enterprise (Custom)` + `$5k-$15k` Audits, BYOK ~85%+ margins, competitor teardown |
| **10** | **[Future Expansion & Roadmap](10-Future-Expansion-and-Roadmap)** | Post-Abhinav milestones, 2027+ expansion (Auto-Protect, Model Change Index, VPC Sidecar, Cold Parquet) |
| **11** | **[Engineering & Testing Guide](11-Contributing-and-Engineering-Guide)** | 2-engineer split (`Vicky` & `Abhinav`), local PowerShell setup, `37/37` pytest suite, CI |
| **12** | **[Judge & Buyer FAQ](12-FAQ)** | All 15 hard technical, statistical, privacy, and business questions answered |
| **13** | **[Troubleshooting & Runbook](13-Troubleshooting-and-Runbook)** | Practical fixes for Docker, Alembic, proxy fail-open, BYOK caps, and pytest |

---

<p align="center">
  <a href="#top"><strong>⬆ Back to top</strong></a>
</p>
