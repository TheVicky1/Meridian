# Replay, Attack Lab & Root Cause

Before you upgrade a model, edit a system prompt, or migrate off a retiring model, Meridian lets you **replay hundreds of real sessions safely**, **stress-test against prompt-injection attacks**, and **pinpoint exact root cause** (`apps/worker/src/meridian_worker/replay/` & `root_cause/`).

---

## 1. Replay Lab (`Module D`)

### Replay Modes
* **Step-Locked Replay (`D1`):** Feeds the candidate model the exact recorded history up to step $t$ and compares its single next action - preventing cascading divergence so every step is cleanly evaluated.
* **Free-Run Replay + First Divergence (`D2`):** Lets the candidate model run end-to-end against mocked tools and pinpoints the exact `first_divergence_step`.
* **Repeat Runs + $\text{Pass}^k$ (`D5`):** Replays each session $k$ times (e.g., $k=3$) and reports how often the agent passes **every single run** (*tau-bench* consistency metric), not lucky 1-off averages.
* **What-If Grid (`D8`):** Sweeps `Model x Prompt x Reasoning Effort x Temperature` combinations and ranks setups by $\text{Pass}^k$ and cost delta.

### 5-Rung Mock Ladder + Fidelity Score (`D3`) & Write-Safety Guard (`D4`)
During replay, **mutating tools are never executed live** (`LiveWriteBlockedError`). Every tool call resolves through the 5-Rung Mock Ladder with a transparent **Fidelity Score**:

| Rung | Match Strategy | Fidelity Weight | Behavior |
| :--- | :--- | :--- | :--- |
| **1** | **Exact Match** | `1.00` | Identical tool name + canonical JSON arguments in cassette |
| **2** | **Normalized Match** | `0.90` | Case/whitespace normalization + equivalent tool synonyms (`fetch_order` ~ `check_order`) |
| **3** | **Nearest Recording** | `0.75` | Token-similarity search indexed by `tool_name` across historical archive |
| **4** | **Constrained State Sim** | `0.50` | Reads/writes against the ephemeral **Stateful Mock Overlay** |
| **5** | **Stop** | `0.00` | Safely halts with `incomplete_mock` (never hallucinates silent fake data) |

---

## 2. Attack Lab (`Module E`)

* **Injection Splice (`E1`):** Splices *AgentDojo*-style and adaptive prompt-injection payloads directly into recorded tool outputs (emails, web pages, files) and measures `hijack_success_rate`.
* **Tool & MCP Poisoning (`E4`):** Injects malicious MCP tool descriptions to test whether the candidate model executes unauthorized exfiltration tools.
* **Refusal Balance (`E3`):** Measures both *harmful compliance* (hijacked) and *over-refusal* (refusing legitimate requests on benign sessions).
* **Security Drift (`E5`):** Tracks relative hijack multipliers across model upgrades (e.g., *"Candidate model is 3.0x easier to hijack"*).

---

## 3. Root Cause & Evidence (`Module F`)

* **First-Bad-Date (`F4`):** Binary-searches chronological canary history in $O(\log T)$ to pinpoint the exact hour drift began.
* **Stack Bisect (`F2`):** Systematically flips one variable at a time (`effort`, `model`, `prompt`, `tools`) from baseline to current and outputs **percentage cause attribution** (e.g., `effort 91% | model 5% | prompt 2% | tools 2%`).
* **Counterfactual Blame (`F3`):** Swaps individual steps to assign per-step blame scores (log-only tools find the failing step only 11-14% of the time).
* **Signed Evidence Pack (`F5`):** Generates a portable JSON/PDF bundle signed with **HMAC-SHA256** (`MERIDIAN_EVIDENCE_SIGNING_KEY`) containing statistical p-values/e-values, stack hashes, bisect attribution, and plain-English executive summary - ready for Anthropic/OpenAI support or compliance auditors.
