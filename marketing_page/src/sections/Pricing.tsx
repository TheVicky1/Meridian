import Container from "@/components/Container";
import PillLink from "@/components/PillLink";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import { APP_URL, CONTACT_EMAIL } from "@/lib/config";

const MAILTO = `mailto:${CONTACT_EMAIL}`;

type Plan = {
  name: string;
  price: string;
  perMonth: boolean;
  features: string[];
  cta: { label: string; href: string; variant: "signal" | "outline" };
  featured?: boolean;
};

const PLANS: Plan[] = [
  {
    name: "Free",
    price: "$0",
    perMonth: true,
    features: ["1 monitored agent", "Flight Recorder + Behaviour Fingerprint", "7-day history"],
    cta: { label: "Get started", href: APP_URL, variant: "outline" },
  },
  {
    name: "Pro",
    price: "$99",
    perMonth: true,
    featured: true,
    features: [
      "Up to 5 agents",
      "30-day history",
      "24/7 Drift Alarm",
      "Replay Lab, 500 replays/mo",
      "Migration certificates",
    ],
    cta: { label: "Enter the Explorer", href: APP_URL, variant: "signal" },
  },
  {
    name: "Enterprise",
    price: "Custom",
    perMonth: false,
    features: [
      "Unlimited agents",
      "365-day history",
      "Attack Lab",
      "Statistical CI gate",
      "Circuit breaker & canary rollout",
      "Self-host / VPC",
      "EU AI Act compliance trail",
      "SSO / RBAC",
    ],
    cta: { label: "Talk to us", href: MAILTO, variant: "outline" },
  },
];

/** SPEC §3.9 — three columns on hairlines; no cards. */
export default function Pricing() {
  return (
    <Section id="pricing" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading>Priced per agent. You bring the keys.</RevealHeading>
        </div>

        <div className="col-span-12 mt-14 grid grid-cols-1 border-t border-rule-night md:mt-20 lg:grid-cols-3">
          {PLANS.map((p, i) => (
            <div
              key={p.name}
              className={`relative flex flex-col border-rule-night pt-8 pb-12 lg:pb-2 ${
                i > 0 ? "border-t lg:border-t-0 lg:border-l lg:pl-8" : "lg:pr-8"
              } ${i === 1 ? "lg:pr-8" : ""}`}
            >
              {p.featured && <span className="price-featured" aria-hidden="true" />}
              <h3 className="text-[17px] font-medium">{p.name}</h3>
              <p className="mt-5 flex items-baseline gap-1.5">
                <span
                  className="text-[48px] font-medium leading-none tracking-[-0.035em] tabular-nums md:text-[56px]"
                  style={{ fontStretch: "88%" }}
                >
                  {p.price}
                </span>
                {p.perMonth && <span className="text-[15px] text-fog">/mo</span>}
              </p>
              <ul className="mt-9 flex-1 space-y-3 text-[15px] leading-[1.45]">
                {p.features.map((f) => (
                  <li key={f} className="price-feature">
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-10">
                <PillLink href={p.cta.href} variant={p.cta.variant}>
                  {p.cta.label}
                </PillLink>
              </div>
            </div>
          ))}
        </div>

        <p className="col-span-12 mt-12 border-t border-rule-night pt-6 text-[15px] leading-[1.55] text-fog md:mt-16">
          <span className="text-paper">Migration audit</span> — done-for-you certificate and stack bisect
          for teams on retiring models. $5,000–$15,000, one-off.{" "}
          <a href={MAILTO} className="text-paper underline decoration-rule-night underline-offset-4 transition-colors duration-300 hover:decoration-paper">
            Talk to us
          </a>
        </p>
      </Container>
    </Section>
  );
}
