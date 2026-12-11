# Business Model & Competitive Moat

## 1. Pricing & Entitlements (BYOK High-Margin SaaS)

Because customers **Bring Your Own Key (BYOK)** for live traffic, hourly canaries, and replays, Meridian carries **zero LLM token COGS**. Our only cost per customer is compressed `JSONB`/Parquet storage and lightweight Python statistical compute (`~$1-$3/mo` per Pro customer), yielding **~85%+ gross margins**.

| Tier | Price | Target Buyer | Included Capabilities |
| :--- | :--- | :--- | :--- |
| **Free** | **\$0 / mo** | Solo devs & evaluation | **1 monitored agent**, Flight Recorder + Behaviour Fingerprint, **7-day rolling history** (free forever, not a trial). |
| **Pro** | **\$99 / mo** | Startups & active AI builders | **Up to 5 agents**, **30-day history**, **24/7 Drift Alarm** (Workload Canaries + Slack/webhook alerts), **Replay Lab** (500 replays/mo, Mock Ladder, Cost/Latency Forecast), **Migration Certificates**. |
| **Enterprise** | **Custom** | Production teams & regulated orgs | **Unlimited agents**, **365-day history**, **Attack Lab** (Injection & MCP Poisoning), **Statistical CI Gate**, **Circuit Breaker & Canary Rollout**, **Self-Host / VPC / Edge Redaction**, **EU AI Act Compliance Trail**, **Drift Network** access, **SSO / RBAC**. |
| **Migration Audit** | **\$5,000 - \$15,000** | Teams on retiring models | White-glove Migration Certificate & Stack Bisect service; converts directly into Enterprise annual contracts. |

---

## 2. Go-To-Market & PLG Conversion Loop

1. **Top-of-Funnel (Zero CAC):** Public **AI Behaviour Weather Report / Model Change Index** (`/weather`) runs hourly tasks against Claude, GPT, and Gemini publicly (the same playbook Gandalf used for Lakera). Catching a real provider shift drives developers straight into the **Free** 1-line proxy.
2. **Free -> Pro (\$99/mo) Triggers:** Adding a 2nd monitored agent, enabling 24/7 Drift Alarms, retaining >7 days of baseline history, or running pre-flight Replay Lab tests.
3. **Pro -> Enterprise (Custom) Triggers:** Attack Lab security audits, GitHub Statistical CI Gate, Circuit Breaker auto-failover, VPC self-hosting, and EU AI Act `audit_logs`.
4. **Early Customer Validation:** 15-20 interviews with production AI teams + 3 free design partners whose real traces refine Golden Set clustering and Noise Floor baselines.

---

## 3. Competitive Matrix & Why Meridian Wins

| Vendor | Focus | How Meridian Differentiates |
| :--- | :--- | :--- |
| **Langfuse** *(ClickHouse)* | OSS tracing & observability | Sits alongside Langfuse traces (via importer) and adds calibrated drift alarms, write-safe replay, and root-cause Stack Bisect. |
| **LangSmith** *(LangChain)* | Tracing & LLM-judge evals | Language-agnostic 1-line proxy + deterministic action fingerprints instead of noisy LLM-as-a-judge text grading. |
| **Braintrust** *(\$249/mo)* | Offline evals & playgrounds | **2.5x lower entry price** (`$99/mo`) + 24/7 live provider drift detection + Circuit Breaker failover. |
| **Raindrop** *(~\$299+/mo)* | Agent monitoring & replay | Catches silent *provider* changes (not just user changes), calibrated Noise Floor, visible Mock Fidelity Score, Write-Safety Guard, Luhn-safe PII redaction, and Attack Lab at **3x lower entry price**. |
| **Kitaru / EvalShift** | Replay mechanics | Adds statistical rigor (Energy Distance, E-values, BH-FDR), Stack Bisect, and the Cross-Customer Drift Network. |
| **ConeReplay** *(\$5k-\$15k)* | Manual migration audits | Automates Migration Certificates (`GO / NO-GO`) on real traffic in minutes. |

---

## 4. The 3-Layer Compounding Moat (Day 0 -> Year 2)

1. **Neutral by Design:** OpenAI owns Promptfoo, Cisco owns Galileo, CrowdStrike owns Fiddler, and ClickHouse owns Langfuse. AI labs will never alarm on their own silent degradations.
2. **History That Compounds:** Months of scrubbed Open Cassettes, calibrated Noise Floors, and auto-mined Behaviour Rules make Meridian deeply sticky - leaving means losing historical baselines.
3. **The Drift Network:** Every new customer sharpens global provider drift detection for everyone else. A new competitor cannot replicate cross-customer telemetry.
