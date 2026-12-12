"use client";
import { type MouseEvent, useCallback, useRef, useState } from "react";
import Logo from "@/components/Logo";
import ScrambleText from "@/components/ScrambleText";
import { getLenis, scrollToHash } from "@/components/SmoothScroll";
import { APP_URL } from "@/lib/config";
import MeridianRuler from "./MeridianRuler";
import MobileMenu from "./MobileMenu";
import { NAV_LINKS } from "./links";

/** In-page `#id` links scroll through Lenis, clear of the nav. */
function onAnchorClick(e: MouseEvent<HTMLAnchorElement>) {
  const href = e.currentTarget.getAttribute("href") ?? "";
  if (!href.startsWith("#") || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if (scrollToHash(href)) e.preventDefault();
}

export default function Navbar() {
  const [activeSection, setActiveSection] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const toTop = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    setMenuOpen(false);
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0);
    else window.scrollTo({ top: 0 });
    if (window.location.hash) history.pushState(null, "", window.location.pathname);
  };

  const closeMenu = useCallback((restoreFocus: boolean) => {
    setMenuOpen(false);
    if (restoreFocus) menuButtonRef.current?.focus();
  }, []);

  return (
    <>
      <header className="nav" data-theme="night" data-open={menuOpen || undefined}>
        <div className="nav-glass" aria-hidden="true" />
        <div className="relative mx-auto flex h-full w-full items-center justify-between px-6 lg:px-10">
          <a
            href="#main"
            onClick={toTop}
            className="nav-logo shrink-0"
            aria-label="Meridian, back to top"
          >
            <Logo showMark={false} showWordmark={true} size={20} title="" />
          </a>

          <div className="flex items-center justify-end gap-6">
            <nav aria-label="Primary" className="hidden items-center lg:flex">
              <ul className="flex items-center gap-7">
                {NAV_LINKS.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href}
                      className="nav-link"
                      data-active={(l.section && l.section === activeSection) || undefined}
                      onClick={l.section ? onAnchorClick : undefined}
                      {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    >
                      <ScrambleText text={l.label} />
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <a href={APP_URL} className="nav-cta hidden lg:inline-flex">
              Explorer
            </a>
            <button
              ref={menuButtonRef}
              type="button"
              className="nav-menu-button lg:hidden"
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={() => setMenuOpen((o) => !o)}
            >
              <span />
              <span />
            </button>
          </div>
        </div>
        <a
          href="#main"
          onClick={toTop}
          className="nav-mascot-notch hidden lg:flex"
          aria-label="Meridian, back to top"
        >
          <svg
            className="nav-mascot-notch-bg"
            viewBox="0 0 280 16"
            width="280"
            height="16"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M0 0 C22 0 26 14 48 14 L232 14 C254 14 258 0 280 0 Z" />
            <path
              d="M0 0.5 C22 0.5 26 14.5 48 14.5 L232 14.5 C254 14.5 258 0.5 280 0.5"
              fill="none"
              stroke="var(--nav-rule)"
              strokeWidth="1.25"
            />
          </svg>
          <Logo
            showMark={true}
            showWordmark={false}
            size={32}
            title=""
            className="relative z-10 -mt-[41px] transition-transform duration-200 hover:scale-105"
          />
        </a>
        <MeridianRuler onActiveChange={setActiveSection} />
      </header>
      <MobileMenu open={menuOpen} onClose={closeMenu} />
    </>
  );
}
