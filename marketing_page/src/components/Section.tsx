import type { ReactNode } from "react";

/**
 * Page section: night ground, paper text, `data-theme="night"`. Every
 * section after the hero opens on a full-width rule-night hairline, which keeps
 * the rhythm now that sections no longer alternate colour.
 */
export default function Section({
  id,
  rule = true,
  className = "",
  children,
}: {
  id: string;
  /** Hairline along the top edge (off for the hero, which opens the page). */
  rule?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const edge = rule ? "border-t border-rule-night" : "";
  return (
    <section id={id} data-theme="night" className={`relative bg-night text-paper ${edge} ${className}`}>
      {children}
    </section>
  );
}
