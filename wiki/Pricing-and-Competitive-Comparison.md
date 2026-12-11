# Pricing & Competitive Comparison

## 1. Business Model & Pricing (BYOK High-Margin SaaS)

Because customers **Bring Your Own Key (BYOK)** for LLM calls, Meridian's COGS is limited to compressed storage and lightweight Python statistical compute (`~$1-$3/mo` per Pro user), yielding **~85%+ gross margins**.

| Tier | Price | Target Buyer | Included Capabilities |
| :--- | :--- | :--- | :--- |
| **Free** | **\$0 / mo** | Solo devs & evaluation | **1 monitored agent**, Flight Recorder + Behaviour Fingerprint, **7-day rolling history** (free forever). |
| **Pro** | **\$99 / mo** | Startups & active AI builders | **Up to 5 agents**, **30-day history**, **24/7 Drift Alarm** (Workload Canaries + Slack/webhook alerts), **Replay Lab** (500 replays/mo, Mock Ladder, Cost/Latency Forecast), **Migration Certificates**. |
| **Enterprise** | **Custom** | Production teams & regulated orgs | **Unlimited agents**, **365-day history**, **Attack Lab** (Injection & MCP Poisoning), **Statistical CI Gate**, **Circuit Breaker & Canary Rollout**, **Self-Host / VPC / Edge Redaction**, **EU AI Act Compliance Trail**, **Drift Network** access, **SSO / RBAC**. |
| **Migration Audit** | **\$5,000 - \$15,000** | Teams on retiring models | White-glove Migration Certificate & Stack Bisect service; converts into Enterprise contracts. |

---

## 2. Competitive Landscape

| Vendor | Focus | Meridian's Advantage |
| :--- | :--- | :--- |
| **Langfuse** *(ClickHouse)* | OSS tracing & observability | We sit on top of Langfuse traces and add calibrated drift alarms, write-safe replay, and root-cause Stack Bisect. |
| **LangSmith** *(LangChain)* | Tracing & LLM-judge evals | Language-agnostic 1-line proxy + deterministic action fingerprints instead of noisy LLM-as-a-judge scores. |
| **Braintrust** *(\$249/mo)* | Offline evals & playgrounds | **2.5x lower entry price** (`$99/mo`) + 24/7 live provider drift detection + Circuit Breaker failover. |
| **Raindrop** *(~\$299+/mo)* | Agent monitoring & replay | Catches silent *provider* changes (not just user changes), calibrated Noise Floor, visible Mock Fidelity Score, Write-Safety Guard, PII redaction, and Attack Lab at **3x lower entry price**. |
| **Kitaru / EvalShift** | Replay mechanics | Adds statistical rigor (Energy Distance, E-values, BH-FDR), Stack Bisect, and the Cross-Customer Drift Network. |
| **ConeReplay** *(\$5k-\$15k)* | Manual migration audits | Automates Migration Certificates (`GO / NO-GO`) on real traffic in minutes. |
