"use client";
import Lenis from "lenis";
import { type ReactNode, useEffect } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

let instance: Lenis | null = null;

/** The live Lenis instance, or null (reduced motion / not mounted yet). */
export function getLenis(): Lenis | null {
  return instance;
}

/**
 * Scroll to an in-page `#id` target, landing just below the 64px nav.
 * The offset is the target's CSS `scroll-margin-top: 64px` (globals.css), which
 * both Lenis (subtracts it in `scrollTo`) and native scrolling honour — so the
 * offset lives in one place and is never applied twice.
 * Focus moves to the target. Returns false when the target does not exist.
 */
export function scrollToHash(hash: string): boolean {
  const target = hash.length > 1 ? document.getElementById(hash.slice(1)) : null;
  if (!target) return false;
  if (instance) instance.scrollTo(target);
  else target.scrollIntoView({ block: "start" });
  if (window.location.hash !== hash) history.pushState(null, "", hash);
  // Move keyboard focus with the view so Tab continues from the target.
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
  return true;
}

/** Lenis smooth scroll; disabled under prefers-reduced-motion. */
export default function SmoothScroll({ children }: { children: ReactNode }) {
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const lenis = new Lenis();
    instance = lenis;
    let raf = requestAnimationFrame(function tick(t) {
      lenis.raf(t);
      raf = requestAnimationFrame(tick);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (instance === lenis) instance = null;
      lenis.destroy();
    };
  }, [reduced]);
  return <>{children}</>;
}
