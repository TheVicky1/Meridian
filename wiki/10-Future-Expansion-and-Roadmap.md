# Future Expansion & Roadmap

> **Current Implementation Status:** **Vicky (`TheVicky1`)** has completed the entire Core Engine (`MRD-V01` - `MRD-V15`) AND Control Plane, Web, Billing & CI Gate (`MRD-A01` - `MRD-A11`, Issues `#4` - `#14`, **`55/55` pytest passing** + `apps/web` build passing). Remaining queue: `#15` (`MRD-A12`), `#16` (`MRD-A14`), `#17` (`MRD-A13`).

---

## 1. Immediate Post-Integration Milestones (After `#15` - `#17` Land)

1. **Full-Stack `docker compose` Integration:** Wire `apps/api` -> `apps/worker` & `apps/proxy` end-to-end against live PostgreSQL 16, and connect real `httpx` OpenAI/Anthropic/Gemini callers using AES-256-GCM decrypted keys from `encrypted_provider_keys`.
2. **Live Production Deployment & Public Weather Report:** Launch `marketing_page/` (`Enter the Explorer`), `apps/web` (`/weather`), `apps/api`, and `apps/proxy` with hourly public benchmark canaries tracking Claude, GPT, and Gemini.
3. **Design Partner Onboarding:** Conduct 15-20 AI engineering team interviews and onboard 3 production design partners.

---

## 2. 2027 & Beyond Product Expansion (Slide 10 Vision)

```mermaid
flowchart LR
    Core["Meridian Core<br/>(detect · replay · prove)"] --> Next1["NEXT: Auto-Protect<br/>(Automated Circuit Breaker Failover)"]
    Core --> Next2["NEXT: Model Change Index<br/>(Public Weekly Provider Report)"]
    Core --> Later1["LATER: Statistical CI Gate<br/>(GitHub PR Regression Blocker)"]
    Core --> Later2["LATER: Attack Lab<br/>(Adaptive Injection & MCP Poisoning)"]
    Core --> Later3["LATER: Compliance Trail<br/>(EU AI Act Post-Market Monitoring)"]
    Core --> Later4["LATER: Self-Host & VPC Sidecar<br/>(Edge PII Scrubbing in Customer Cloud)"]
```

### Scale & Enterprise Engineering Roadmap (V2)
* **Hot / Cold Tiered Storage:** Keep fast `fingerprints` and recent 7-30 day sessions hot in PostgreSQL 16 while archiving older compressed `OpenCassetteV1` blobs to **S3 / GCS Parquet** for multi-million-session enterprises.
* **Client-Side VPC Redaction Sidecar:** A lightweight open-source collector running inside regulated customer VPCs that tokenizes PII/secrets *before* telemetry ever leaves their network, with Customer-Managed Encryption Keys (CMEK).
* **Optional Thin Framework Plugins:** 5-line optional hooks for **LangGraph**, **CrewAI**, and **Claude Agent SDK** to capture internal graph node transitions, memory reads, and human-in-the-loop interrupts alongside HTTP proxy traffic.
* **Cut-Point Replay (`D9`) & Bit-Exact Mode (`D10`):** Hybrid live+recorded step execution (*Microsoft Chronicle*) and batch-invariant deterministic kernels (*Thinking Machines*) for self-hosted open-weights models.
