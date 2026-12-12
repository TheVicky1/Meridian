# Meridian Marketing Page (`marketing_page/`)

> **Purpose:** The standalone public landing & marketing website for **Meridian** - designed to look like a real-life, high-craft B2B developer product.  
> **Primary CTA:** **"Enter the Explorer"** (plus interactive clicker/preview demo) → redirects visitors directly into the main **Meridian Platform** (`apps/web`).

---

## 1. Visual Identity & Aesthetic
* **Palette (Aligned with Meridian Brand Deck):** Minimalist warm off-white/cream (`#F5F4EF`), deep ink black (`#0A0A0A`), and signature highlight yellow (`#F5E614`) with crisp hairline borders and an animated **ECG / Heartbeat Drift Line** motif.
* **Tech Stack:** Next.js / Tailwind CSS (or static-exported landing site), zero-bloat, fast-loading, mobile-responsive.

---

## 2. Landing Page Sections & Content

1. **Hero Section:**
   * Headline: *"The black box recorder for the age of AI agents."*
   * Subheadline: *"Your agent changed. Your customers noticed first. Change one URL and get five layers of protection."*
   * **Primary CTA:** **`Enter the Explorer →`** (redirects to the main Meridian platform / live explorer).
   * **Secondary CTA:** `View Live Weather Report` (`/weather`).
2. **Interactive Clicker / Live Explorer Preview:**
   * An embedded, clickable interactive widget right on the landing page where visitors can toggle `thinking_effort: high → medium` (recreating the March 2026 AMD/Anthropic incident) and watch the **8-Axis Behaviour Radar** turn from green to red in real time - with an **`Enter the Explorer`** button to inspect the full Evidence Pack inside the main app.
3. **The Problem & Evidence Strip:**
   * Real-world stats (`45%` passed evals then failed, `4%` trust automated evals, `81%` run 3+ models) + the 4 historical incidents (Stanford/Berkeley, OpenAI, Anthropic, AMD `6,852` sessions).
4. **The 6-Layer Stack Overview (`0–5`):**
   * Clean visual breakdown of Flight Recorder → Behaviour Fingerprint (The Core) → Drift Alarm → Replay & Attack Lab → Root Cause → Auto-Protect.
5. **1-Line Integration Snippet:**
   * Shows how simple onboarding is (`OPENAI_BASE_URL=https://proxy.meridian.dev/...`).
6. **Pricing Section (`$0 / $99 / Custom`):**
   * Transparent BYOK pricing cards (**Free \$0**, **Pro \$99/mo**, **Enterprise Custom**, **Migration Audit \$5k–\$15k**), each with **`Enter the Explorer`** / **`Get Started`** CTAs.
7. **Footer:**
   * Tagline: *"Autonomy without a record is just hope."* · `detect · replay · prove` · Links to GitHub, Docs, and the main Meridian App.

---

## 3. Ownership
* **Implementer:** **Vicky (`TheVicky1`)** (isolated inside `marketing_page/` with zero overlap with `apps/proxy`, `apps/worker`, `infra/db`, or `packages/cassette_schema`).
