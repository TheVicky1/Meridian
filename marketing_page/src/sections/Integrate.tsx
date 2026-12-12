import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import DiffBlock from "@/components/integrate/DiffBlock";
import PathDiagram from "@/components/integrate/PathDiagram";

const FACTS = [
  { value: "< 5 ms", line: "p99 overhead on live traffic" },
  { value: "Fail-open", line: "if Meridian fails, your call still succeeds" },
  { value: "0 keys stored", line: "live API keys are read in memory, never written" },
];

/** SPEC §3.8 — onboarding is one base URL. */
export default function Integrate() {
  return (
    <Section id="integrate" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading className="text-paper">One line. Any language.</RevealHeading>
        </div>

        {/* xl: the diff and the request path it creates side by side; stacked below. */}
        <div className="col-span-12 mt-14 md:mt-20 xl:col-span-7">
          <DiffBlock />
        </div>

        <div className="col-span-12 mt-14 self-center md:mt-16 xl:col-span-5 xl:col-start-8 xl:mt-20 xl:pl-6">
          <PathDiagram />
        </div>

        <dl className="col-span-12 mt-16 grid grid-cols-1 border-t border-rule-night md:mt-24 md:grid-cols-3">
          {FACTS.map((f, i) => (
            <div
              key={f.value}
              className={`flex flex-col-reverse justify-end border-rule-night py-6 md:pt-7 md:pb-0 ${
                i > 0 ? "border-t md:border-t-0 md:border-l md:pl-6" : "md:pr-6"
              }`}
            >
              <dt className="mt-2 text-[14px] leading-[1.45] text-fog">{f.line}</dt>
              <dd
                className="text-[28px] font-medium leading-[1.1] tracking-[-0.02em] text-paper"
                style={{ fontStretch: "88%" }}
              >
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      </Container>
    </Section>
  );
}
