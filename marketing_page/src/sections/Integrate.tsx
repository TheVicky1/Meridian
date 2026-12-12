import Container from "@/components/Container";
import RevealHeading from "@/components/RevealHeading";
import Section from "@/components/Section";
import DiffBlock from "@/components/integrate/DiffBlock";
import ProxyFlow from "@/components/integrate/ProxyFlow";

/** SPEC §3.8 — onboarding is one base URL. */
export default function Integrate() {
  return (
    <Section id="integrate" className="py-24 md:py-40">
      <Container>
        <div className="col-span-12 md:col-span-8">
          <RevealHeading className="text-paper">One line. Any language.</RevealHeading>
        </div>

        <div className="col-span-12 mt-10">
          <DiffBlock />
        </div>

        <div className="col-span-12 mt-14 md:mt-20">
          <ProxyFlow />
        </div>
      </Container>
    </Section>
  );
}
