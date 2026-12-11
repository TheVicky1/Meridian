# Judge & Buyer FAQ

### 1. "Raindrop already does this."
Raindrop tests changes *you* make. Meridian also catches silent changes the *provider* makes without telling you, proves them statistically, and isolates root cause via Stack Bisect. Raindrop samples 10 events by default; Meridian calibrates a Noise Floor and reports statistical confidence. Raindrop invents missing tool answers silently; Meridian exposes a 5-Rung Mock Ladder with a visible Fidelity Score and blocks live write tools by default. Meridian also tests prompt-injection attacks on your real sessions.

### 2. "Kitaru is free and open source."
Kitaru is a replay engine. Meridian is the audit and intelligence layer on top: statistics, 24/7 Drift Alarms, Action Fingerprints, Attack Lab, and Stack Bisect. We even include a Kitaru trace importer (`import_trace(source="kitaru")`).

### 3. "Why won't OpenAI or Anthropic build this?"
Conflict of interest: no AI lab will alert customers on its own silent degradations. Both disclosed past incidents only after public outcry, OpenAI shut down its Evals product (Nov 30, 2026), and **81%** of large enterprises run **3+ model families** - requiring a neutral cross-provider tool.

### 4. "LLMs are random. How can replay mean anything?"
That is exactly why Meridian exists. A 2026 study showed a single run per test case recovered **0 of 457 confirmed behaviour changes**, and ~50% of reported changes were pure noise. Meridian calibrates each model's **Noise Floor** first, runs $N$ repeat runs ($\text{Pass}^k$), and applies Energy-Distance permutation tests + sequential **e-values** + **Benjamini-Hochberg FDR**.

### 5. "Can you prove the provider changed the model?"
We provide high-confidence statistical evidence, not courtroom proof. Like a smoke detector: calibrated confidence (`99.2%`), First-Bad-Date, Stack Bisect attribution (`effort 91% | model 5%`), and an HMAC-signed Evidence Pack.

### 6. "What if the new model calls a tool you never recorded?"
The **5-Rung Mock Ladder**: `Exact (1.0) -> Normalized (0.9) -> Nearest (0.75) -> Constrained State Sim (0.5) -> Stop (0.0)`. Every fallback visibly lowers the Fidelity Score, and mutating write tools are never called live (`LiveWriteBlockedError`).

### 7. "Isn't replay expensive?"
Customers **Bring Your Own Key (BYOK)**. We run ultra-cheap 1-token **Logprob Canaries** (`<$0.01/hr`) first, optimize prompt-caching ordering, use a Sample-Size Planner, and enforce hard per-agent `max_daily_canary_spend_usd` caps via `SpendGuard`.

### 8. "What about privacy and personal data?"
We scrub PII at capture (`PostgresExchangeSink` and `SessionPiiScrubber`) with consistent session-scoped tokens (`<<EMAIL_1>>`, Luhn-validated `<<CARD_1>>`) so replays remain coherent, and support self-hosting / VPC edge redaction.

### 9. "Who opens this on Monday morning?"
Any AI or Platform Engineer running agents in production - especially teams facing model retirements (`gpt-4o`, `gpt-4.1`, `claude-opus-4-5`) or compliance mandates (**EU AI Act**).

### 10. "How do you get customers?"
Zero-friction 1-line proxy setup, a Free tier for 1 agent (7-day history), trace importers (Langfuse, LangSmith, OTel), and our public **AI Behaviour Weather Report / Model Change Index** (`/weather`) turning every provider incident into inbound developer signups.

### 11. "Isn't this just observability? That's crowded."
Observability tools tell you *what happened*. Meridian tells you *what changed, whether it is statistically real, why, and whether it is safe to ship*.

### 12. "Why couldn't a team just build this in-house?"
Some giants do (T-Mobile runs old and new agent versions side by side), which proves the need - but Noise Floor calibration, e-values, the 5-Rung Mock Ladder, Stack Bisect, and the cross-customer Drift Network are hard to build in-house.

### 13. "What's the business model?"
High-margin BYOK SaaS: **Free (`$0/mo`, 1 agent, 7d)** -> **Pro (`$99/mo`, 5 agents, 30d, Drift Alarm + Replay Lab + Migration Certs)** -> **Enterprise (`Custom`, unlimited, 365d, Attack Lab, CI Gate, Circuit Breaker, Self-Host/VPC, Compliance)** + **`$5k-$15k` Migration Audits**. ~85%+ gross margins.
