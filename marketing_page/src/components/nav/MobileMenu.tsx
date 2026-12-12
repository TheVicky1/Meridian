"use client";
import { type MouseEvent, useEffect, useRef } from "react";
import { getLenis, scrollToHash } from "@/components/SmoothScroll";
import { APP_URL, GITHUB_URL } from "@/lib/config";
import { GitHubIcon, NAV_LINKS } from "./links";

/**
 * Full-height night sheet under the navbar (< 768px): links at 32px + CTA.
 * Locks page scroll while open; Escape closes and returns focus to the button.
 */
export default function MobileMenu({
  open,
  onClose,
}: {
  open: boolean;
  onClose: (restoreFocus: boolean) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    getLenis()?.stop();
    listRef.current?.querySelector("a")?.focus({ preventScroll: true });

    // Everything except the nav bar and this sheet is unreachable while open.
    const sheet = sheetRef.current;
    const background = Array.from(document.body.children).filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement && el !== sheet && !el.matches("header.nav") && !el.inert,
    );
    background.forEach((el) => (el.inert = true));

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose(true);
    };
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => wide.matches && onClose(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      html.style.overflow = prevOverflow;
      background.forEach((el) => (el.inert = false));
      getLenis()?.start();
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open, onClose]);

  const onAnchor = (e: MouseEvent<HTMLAnchorElement>) => {
    const href = e.currentTarget.getAttribute("href") ?? "";
    e.preventDefault();
    onClose(false);
    // Wait for the scroll lock to lift before scrolling.
    // scrollToHash moves focus to the section; if it is missing, refocus the button.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!scrollToHash(href)) onClose(true);
      }),
    );
  };

  return (
    <div
      ref={sheetRef}
      id="mobile-menu"
      className="mobile-menu md:hidden"
      data-theme="night"
      data-open={open || undefined}
      inert={!open}
      aria-hidden={!open}
    >
      <nav aria-label="Mobile" className="flex h-full flex-col px-5 pb-8 pt-16">
        <ul ref={listRef} className="mt-6">
          {NAV_LINKS.map((l, i) => (
            <li key={l.label} style={{ transitionDelay: open ? `${60 + i * 40}ms` : "0ms" }}>
              <a
                href={l.href}
                onClick={l.section ? onAnchor : () => onClose(true)}
                {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-auto flex items-center gap-4">
          <a
            href={APP_URL}
            onClick={() => onClose(false)}
            className="nav-cta inline-flex h-12 flex-1 justify-center text-[15px]"
          >
            Enter the Explorer
          </a>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onClose(true)}
            className="nav-icon inline-flex h-12 w-12 justify-center rounded-full border border-rule-night"
            aria-label="Meridian on GitHub"
          >
            <GitHubIcon />
          </a>
        </div>
      </nav>
    </div>
  );
}
