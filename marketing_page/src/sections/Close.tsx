"use client";
import ChronometerDither from "@/components/close/ChronometerDither";
import ScrubStatement from "@/components/close/ScrubStatement";
import Footer from "@/components/footer/Footer";
import PillLink from "@/components/PillLink";
import Section from "@/components/Section";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { APP_URL } from "@/lib/config";

/** SPEC §3.10 — dithered chronometer, the closing statement, the CTA, then the footer. */
export default function Close() {
  const reduced = useReducedMotion();
  return (
    <Section id="close" className="overflow-hidden pt-24 md:pt-40">
      <div className="mx-auto flex w-full max-w-[1320px] flex-col items-center px-5 md:px-8">
        <ChronometerDither reducedMotion={reduced} />
        <div className="mt-16 md:mt-20">
          <ScrubStatement reducedMotion={reduced} />
        </div>
        <PillLink href={APP_URL} className="mt-12 md:mt-14">
          Enter the Explorer
        </PillLink>
      </div>
      <div className="mt-36 md:mt-52">
        <Footer />
      </div>
    </Section>
  );
}
