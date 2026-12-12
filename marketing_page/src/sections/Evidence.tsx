import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import EvidenceFigures, { type EvidenceFigure } from "@/components/evidence/EvidenceFigures";
import Seismograph, { type EvidenceIncident } from "@/components/evidence/Seismograph";

/** Severity sets excursion amplitude; Mar 2026 is the largest (SPEC §3.4). */
const INCIDENTS: EvidenceIncident[] = [
  {
    date: "2023-07",
    severity: 0.62,
    when: "Jul 2023",
    who: "Stanford / Berkeley",
    figure: "97.6% → 2.4%",
    caption: "GPT-4 prime accuracy",
  },
  {
    date: "2025-04",
    severity: 0.48,
    when: "Apr 2025",
    who: "OpenAI",
    figure: "4 days",
    caption: "GPT-4o sycophancy rollback",
  },
  {
    date: "2025-08",
    severity: 0.56,
    when: "Aug 2025",
    who: "Anthropic",
    figure: "16%",
    caption: "Sonnet 4 requests degraded",
  },
  {
    date: "2026-03",
    severity: 1,
    when: "Mar 2026",
    who: "Anthropic / AMD",
    figure: "6.6 → 2.0",
    caption: "file reads per edit · 6,852 sessions",
    emphasis: true,
  },
];

const FIGURES: EvidenceFigure[] = [
  { value: 45, suffix: "%", text: "of teams saw an agent pass evals, then fail in front of customers" },
  { value: 4, suffix: "%", text: "trust automated evaluation on its own" },
  { value: 37, suffix: "%", text: "check quality on live traffic, while 89% trace their agents" },
];

/** SPEC §3.4 — four silent degradations, each caught by users first. */
export default function Evidence() {
  return (
    <Section id="evidence" className="overflow-clip py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading>Even the labs miss it. Every time, users caught it first.</RevealHeading>
        </div>

        <div className="col-span-12 mt-14 md:mt-20">
          <Seismograph incidents={INCIDENTS} />
        </div>

        <div className="col-span-12 mt-24 md:mt-32">
          <EvidenceFigures figures={FIGURES} />
          <p className="mt-8 text-[13.5px] text-fog">
            LangChain State of Agent Engineering 2025; industry surveys.
          </p>
        </div>
      </Container>
    </Section>
  );
}
