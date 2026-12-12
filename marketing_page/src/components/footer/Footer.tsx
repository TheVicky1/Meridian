"use client";
import type { MouseEvent } from "react";
import Link from "next/link";
import Logo, { WORDMARK_VIEWBOX, Wordmark } from "@/components/Logo";
import UtcClock from "@/components/footer/UtcClock";
import { scrollToHash } from "@/components/SmoothScroll";
import { APP_URL, CONTACT_EMAIL, DOCS_URL, GITHUB_URL, WEATHER_URL } from "@/lib/config";

type Column = { heading: string; links: { label: string; href: string; external?: boolean }[] };

const COLUMNS: Column[] = [
  {
    heading: "Product",
    links: [
      { label: "Explorer", href: APP_URL },
      { label: "Weather report", href: WEATHER_URL },
      { label: "Pricing", href: "#pricing" },
    ],
  },
  {
    heading: "Developers",
    links: [
      { label: "Docs", href: DOCS_URL, external: true },
      { label: "GitHub", href: GITHUB_URL, external: true },
      { label: "Open Cassette spec", href: `${GITHUB_URL}/tree/main/packages/cassette_schema`, external: true },
    ],
  },
  {
    heading: "Company",
    links: [
      { label: "Contact", href: `mailto:${CONTACT_EMAIL}` },
      { label: "Privacy Policy", href: "/privacy" },
    ],
  },
];

/** In-page `#id` links scroll through Lenis, clear of the nav (as in the navbar). */
function onAnchorClick(e: MouseEvent<HTMLAnchorElement>) {
  const href = e.currentTarget.getAttribute("href") ?? "";
  if (!href.startsWith("#") || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (scrollToHash(href)) e.preventDefault();
}

const [, , WM_W, WM_H] = WORDMARK_VIEWBOX.split(" ").map(Number);
/** Share of the giant wordmark the page bottom crops away. */
const CROP = 0.22;

/**
 * SPEC §3.10 footer: hairline, four columns, bottom row with the live
 * Greenwich clock, then the giant "meridian" wordmark (#141412 on night)
 * cropped by the page bottom. Rendered inside the `close` section so the
 * navbar ruler keeps "Close" active to the last pixel.
 */
export default function Footer() {
  return (
    <footer className="mx-auto w-full max-w-[1320px] px-5 md:px-8">
      <div className="grid grid-cols-12 gap-x-6 gap-y-12 border-t border-rule-night pt-14 md:pt-16">
        <div className="col-span-12 lg:col-span-6">
          <a href="#record" onClick={onAnchorClick} className="inline-flex rounded-[4px]" aria-label="Meridian, back to top">
            <Logo size={30} showWordmark={true} title="" />
          </a>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.heading} aria-label={c.heading} className="col-span-6 sm:col-span-4 lg:col-span-2">
            <h3 className="text-[13.5px] text-fog">{c.heading}</h3>
            <ul className="mt-5 space-y-3">
              {c.links.map((l) => (
                <li key={l.label}>
                  {l.href.startsWith("/") ? (
                    <Link
                      href={l.href}
                      className="text-[15px] text-paper/85 transition-colors duration-300 hover:text-paper"
                    >
                      {l.label}
                    </Link>
                  ) : (
                    <a
                      href={l.href}
                      onClick={onAnchorClick}
                      {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="text-[15px] text-paper/85 transition-colors duration-300 hover:text-paper"
                    >
                      {l.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="mt-20 flex flex-col gap-3 border-t border-rule-night pt-6 text-[13.5px] text-fog sm:flex-row sm:items-center sm:justify-between md:mt-28">
        <p>© 2026 Meridian. All rights reserved.</p>
        <UtcClock />
      </div>

      <div
        aria-hidden="true"
        className="mt-16 overflow-hidden md:mt-24"
        style={{ aspectRatio: `${WM_W} / ${WM_H * (1 - CROP)}` }}
      >
        <svg viewBox={WORDMARK_VIEWBOX} className="block h-auto w-full" style={{ color: "#141412" }}>
          <Wordmark />
        </svg>
      </div>
    </footer>
  );
}
