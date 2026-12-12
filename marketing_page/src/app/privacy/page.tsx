import type { Metadata } from "next";
import Link from "next/link";
import Footer from "@/components/footer/Footer";
import { CONTACT_EMAIL } from "@/lib/config";

export const metadata: Metadata = {
  title: "Privacy Policy | Meridian",
  description:
    "How Meridian protects live API keys, scrubs PII at capture, enforces retention limits, and handles telemetry.",
};

const SECTIONS = [
  {
    num: "01",
    title: "Dual-Key Isolation",
    body: "Live request credentials (Authorization, x-api-key, x-goog-api-key) are read strictly in memory to forward traffic over TLS and are never written to disk, databases, or logs. Background keys used for scheduled canaries and Replay Lab are stored in an AES-256-GCM encrypted vault and decrypted only inside worker memory.",
  },
  {
    num: "02",
    title: "PII Redaction at Capture",
    body: "Meridian scrubs personal data (emails, phone numbers, tokens, and identifiers) at ingestion using deterministic placeholder tokens. This allows Replay Lab and behavioural fingerprinting to run accurately without retaining unredacted user data.",
  },
  {
    num: "03",
    title: "Action Telemetry & Drift Network",
    body: "Meridian fingerprints what agents do (tool-call sequences, step counts, read-before-write ratios, latency, cost, and stop reasons). Cross-customer Drift Network signals share only anonymized, aggregate numeric shift metrics, never prompts, source code, or customer identities.",
  },
  {
    num: "04",
    title: "Retention, Deletion & Self-Hosting",
    body: "Recorded sessions expire automatically according to your plan (7 days Free, 30 days Pro, 365 days Enterprise) via Meridian's automated TTL reaper. Enterprise teams can deploy Meridian inside their own VPC or self-hosted environment with immutable EU AI Act audit logs.",
  },
  {
    num: "05",
    title: "Your Rights & Contact",
    body: `You may export, purge, or request deletion of your organization's cassettes and account records at any time. For privacy inquiries or data requests, contact ${CONTACT_EMAIL}.`,
  },
];

export default function PrivacyPolicyPage() {
  return (
    <main id="main" className="min-h-screen bg-night pt-28 text-paper">
      <section className="mx-auto w-full max-w-[880px] px-5 pb-20 md:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-rule-night pb-8">
          <div>
            <p className="font-mono text-[12px] uppercase tracking-[0.16em] text-signal">
              Legal &amp; Data Protection
            </p>
            <h1 className="mt-3 text-[36px] font-medium tracking-[-0.03em] leading-[1.05] md:text-[48px]">
              Privacy Policy
            </h1>
            <p className="mt-3 font-mono text-[13px] text-fog">
              Effective Date: December 12, 2026
            </p>
          </div>

          <Link
            href="/"
            className="rounded-full border border-rule-night px-4 py-2 font-mono text-[12px] text-paper/85 transition-colors hover:border-paper/40 hover:text-paper"
          >
            ← Back to Meridian
          </Link>
        </div>

        <p className="mt-8 text-[16px] leading-[1.65] text-paper/80">
          Meridian is built on a privacy-first architecture: monitor agent behaviour, catch silent
          provider drift, and prove regressions without exposing live credentials or unredacted
          customer data.
        </p>

        <div className="mt-10 divide-y divide-rule-night border-y border-rule-night">
          {SECTIONS.map((s) => (
            <article key={s.num} className="grid gap-3 py-7 md:grid-cols-12 md:gap-6">
              <div className="md:col-span-4">
                <span className="font-mono text-[12px] text-signal">{s.num}</span>
                <h2 className="mt-1 text-[18px] font-medium tracking-[-0.01em] text-paper">
                  {s.title}
                </h2>
              </div>
              <p className="text-[15px] leading-[1.65] text-paper/75 md:col-span-8">
                {s.body}
              </p>
            </article>
          ))}
        </div>
      </section>

      <Footer />
    </main>
  );
}
