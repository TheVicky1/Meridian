"use client";
import { type MouseEvent, useCallback, useRef, useState } from "react";
import Container from "@/components/Container";
import Logo from "@/components/Logo";
import Mascot from "@/components/Mascot";
import { getLenis, scrollToHash } from "@/components/SmoothScroll";
import { APP_URL, GITHUB_URL } from "@/lib/config";
import MeridianRuler from "./MeridianRuler";
import MobileMenu from "./MobileMenu";
import { GitHubIcon, NAV_LINKS } from "./links";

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
        <Container className="relative h-full items-center">
          <a
            href="#main"
            onClick={toTop}
            className="nav-logo col-span-6 justify-self-start lg:col-span-4"
            aria-label="Meridian, back to top"
          >
            <Logo size={26} title="" />
          </a>

          <div className="col-span-6 flex items-center justify-end gap-5 lg:col-span-8">
            <nav aria-label="Primary" className="hidden items-center lg:flex">
              <ul className="flex items-center gap-6">
                {NAV_LINKS.map((l) => (
                  <li key={l.label}>
                    <a
                      href={l.href}
                      className="nav-link"
                      data-active={(l.section && l.section === activeSection) || undefined}
                      onClick={l.section ? onAnchorClick : undefined}
                      {...(l.external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    >
                      {l.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="nav-icon hidden lg:inline-flex"
              aria-label="Meridian on GitHub"
            >
              <GitHubIcon />
            </a>
            <a href={APP_URL} className="nav-cta hidden lg:inline-flex">
              Enter the Explorer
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
        </Container>
        <a
          href="#main"
          onClick={toTop}
          className="nav-mascot-notch hidden lg:flex"
          aria-label="Meridian mascot, back to top"
        >
          <svg
            className="nav-mascot-notch-bg"
            viewBox="0 0 128 24"
            width="128"
            height="24"
            aria-hidden="true"
            focusable="false"
          >
            <path d="M0 0 C28 0 36 22 64 22 C92 22 100 0 128 0 Z" />
          </svg>
          <Mascot size={28} title="" className="relative z-10 -mt-3 transition-transform duration-200 group-hover:scale-105" />
        </a>
        <MeridianRuler onActiveChange={setActiveSection} />
      </header>
      <MobileMenu open={menuOpen} onClose={closeMenu} />
    </>
  );
}
