"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useInView } from "@/hooks/useInView";

/** Display heading with a one-time blur(8px)->sharp 0.8s reveal at 30% in view. */
export default function RevealHeading({
  as: Tag = "h2",
  size = "h2",
  className = "",
  trigger = "inView",
  delayMs = 0,
  children,
}: {
  as?: "h1" | "h2";
  size?: "display" | "h2";
  className?: string;
  /** "inView" reveals once at 30% in view; "mount" reveals after `delayMs`. */
  trigger?: "inView" | "mount";
  delayMs?: number;
  children: ReactNode;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  const seen = useInView(ref, 0.3, true);
  const [timed, setTimed] = useState(false);
  useEffect(() => {
    if (trigger !== "mount") return;
    const id = setTimeout(() => setTimed(true), delayMs);
    return () => clearTimeout(id);
  }, [trigger, delayMs]);
  const shown = trigger === "mount" ? timed : seen;
  const sizing =
    size === "display"
      ? "text-[48px] md:text-[88px]"
      : "text-[36px] md:text-[56px]";
  return (
    <Tag
      ref={ref}
      className={`reveal-heading ${shown ? "is-revealed" : ""} font-display mx-auto max-w-[24ch] text-center text-balance font-medium tracking-[-0.03em] leading-[1.02] ${sizing} ${className}`}
    >
      {children}
    </Tag>
  );
}
