"use client";
import { type RefObject, useEffect, useState } from "react";

/**
 * Whether the element is intersecting the viewport at `threshold`.
 * With `once`, stays true after first intersection.
 */
export function useInView(
  ref: RefObject<Element | null>,
  threshold = 0.3,
  once = false,
): boolean {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          if (once) io.disconnect();
        } else if (!once) setInView(false);
      },
      { threshold },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, threshold, once]);
  return inView;
}
