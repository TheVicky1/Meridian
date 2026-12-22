"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

function typing(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  if (!t) return false;
  return t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName);
}

/**
 * Inbox keys for a list pane: j / k move the selection (and open it in the detail pane),
 * Enter opens the first item when nothing is selected, "/" focuses the search box.
 * Extra single-letter shortcuts (e = acknowledge, n = new, g = golden…) come in `extra`.
 */
export function useListKeys({
  hrefs,
  current,
  searchRef,
  extra = {},
}: {
  hrefs: string[];
  current: number;
  searchRef?: React.RefObject<HTMLInputElement | null>;
  extra?: Record<string, () => void>;
}) {
  const router = useRouter();
  const state = useRef({ hrefs, current, extra });
  state.current = { hrefs, current, extra };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (typing(e)) {
        if (e.key === "Escape") (e.target as HTMLElement).blur();
        return;
      }
      // Leave keys alone while a dialog or menu is open.
      if (document.querySelector("[data-modal-open], .menu")) return;
      const { hrefs: list, current: cur, extra: ex } = state.current;
      const go = (i: number) => {
        if (!list.length) return;
        const next = Math.max(0, Math.min(list.length - 1, i));
        router.push(list[next], { scroll: false });
        window.requestAnimationFrame(() =>
          document.querySelectorAll<HTMLElement>("[data-rows] [data-row]")[next]?.scrollIntoView({ block: "nearest" }),
        );
      };
      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        go(cur < 0 ? 0 : cur + 1);
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        go(cur < 0 ? 0 : cur - 1);
      } else if (e.key === "Enter" && cur < 0 && list.length && (e.target === document.body || e.target === document.documentElement)) {
        // Only when nothing is focused: Enter on a focused button or link keeps its own meaning.
        e.preventDefault();
        go(0);
      } else if (e.key === "/" && searchRef?.current) {
        e.preventDefault();
        searchRef.current.focus();
      } else if (ex[e.key]) {
        e.preventDefault();
        ex[e.key]();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, searchRef]);
}
