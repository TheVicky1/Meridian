"use client";
import { type RefObject, useCallback, useEffect, useRef } from "react";
import { sectionProgress } from "@/lib/scroll";

type Listener = (progress: number) => void;

/**
 * Scroll progress (0..1) of a sticky scene, without React re-renders.
 *
 * ```ts
 * const { progressRef, subscribe } = useScrollProgress(sectionRef);
 * useEffect(() => subscribe((p) => draw(p)), [subscribe]);
 * ```
 * - `progressRef.current` always holds the latest value (read it inside your own rAF loop).
 * - `subscribe(cb)` registers a callback fired from one rAF tick when progress
 *   changes (and once immediately with the current value); returns an unsubscribe.
 * Progress is 0 when the section top hits the viewport top and 1 when its bottom
 * hits the viewport bottom. Scroll updates only run while the section is near the viewport; entering/leaving and resizes always recompute, so the value settles at 0 or 1.
 */
export function useScrollProgress(ref: RefObject<HTMLElement | null>) {
  const progressRef = useRef(0);
  const listeners = useRef(new Set<Listener>());

  const subscribe = useCallback((cb: Listener) => {
    listeners.current.add(cb);
    cb(progressRef.current);
    return () => {
      listeners.current.delete(cb);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let active = true;

    const compute = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const p = sectionProgress(r.top, r.height, window.innerHeight);
      if (p !== progressRef.current) {
        progressRef.current = p;
        listeners.current.forEach((cb) => cb(p));
      }
    };
    const schedule = () => {
      if (active && !raf) raf = requestAnimationFrame(compute);
    };

    const io = new IntersectionObserver(
      ([e]) => {
        active = e.isIntersecting;
        // Always recompute on a transition (including leaving) so a fast
        // fling or anchor jump settles at 0 or 1 instead of a stale value.
        if (raf) cancelAnimationFrame(raf);
        compute();
      },
      { rootMargin: "100px 0px" },
    );
    io.observe(el);
    const ro = new ResizeObserver(() => {
      if (!raf) raf = requestAnimationFrame(compute);
    });
    ro.observe(el);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    return () => {
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref]);

  return { progressRef, subscribe };
}
