"use client";

import { useEffect } from "react";
import { APP_URL } from "@/lib/config";
import { HANDOFF_MS, isExplorerLink, withLandingMark } from "@/lib/handoff";

/**
 * "Enter the Explorer": every link into the app fades the landing page to night, then
 * navigates with ?from=landing so the Explorer settles in from the same night.
 */
export default function ExplorerHandoff() {
  useEffect(() => {
    const reset = () => document.documentElement.classList.remove("explorer-leaving");
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      if (!isExplorerLink(a.href, APP_URL)) return;
      e.preventDefault();
      const next = withLandingMark(a.href, APP_URL);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        window.location.assign(next);
        return;
      }
      document.documentElement.classList.add("explorer-leaving");
      window.setTimeout(() => window.location.assign(next), HANDOFF_MS);
    };
    document.addEventListener("click", onClick);
    // Coming back with the browser's back button restores the page from cache: undo the fade.
    window.addEventListener("pageshow", reset);
    return () => {
      document.removeEventListener("click", onClick);
      window.removeEventListener("pageshow", reset);
    };
  }, []);
  return <div className="explorer-veil" aria-hidden="true" />;
}
