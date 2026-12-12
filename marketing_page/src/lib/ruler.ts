/**
 * The meridian ruler: the navbar's bottom hairline as a graduated scale.
 *
 * All positions live in "scroll space": x = 0 when the page is at the top,
 * x = 1 at the bottom. A section's tick sits at the x where the viewport
 * centre reaches the section's top, so the travelling yellow tick (at
 * x = progress) is inside a section's span exactly while that section is
 * the active one (the section containing the viewport centre).
 */

export type RulerSection = { id: string; name: string; top: number; height: number };

export type RulerTick = {
  id: string;
  name: string;
  /** x fraction (0..1) of the section start. */
  start: number;
  /** x fraction (0..1) of the section end. */
  end: number;
};

export type RulerState = {
  /** Scroll progress 0..1 — the yellow tick's x fraction. */
  progress: number;
  ticks: RulerTick[];
  /** Index into `ticks` of the section containing the viewport centre, or -1. */
  active: number;
};

const NAMES: Record<string, string> = {
  record: "Record",
  thesis: "Thesis",
  evidence: "Evidence",
  monitor: "Monitor",
  layers: "Layers",
  figure: "Figure 1",
  integrate: "Integrate",
  pricing: "Pricing",
  close: "Close",
};

/** Short ruler name for a section id, or null if the section is not on the ruler. */
export function sectionName(id: string): string | null {
  return NAMES[id] ?? null;
}

const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;
const clamp01 = (v: number) => clamp(v, 0, 1);

export function computeRuler({
  sections,
  docHeight,
  viewportHeight,
  scrollY,
}: {
  sections: RulerSection[];
  docHeight: number;
  viewportHeight: number;
  scrollY: number;
}): RulerState {
  const range = docHeight - viewportHeight;
  const scrollable = range > 0;
  const progress = scrollable ? clamp01(scrollY / range) : 0;

  // Page y -> ruler x, measured at the viewport centre.
  const toX = (y: number) =>
    scrollable
      ? clamp01((y - viewportHeight / 2) / range)
      : docHeight > 0
        ? clamp01(y / docHeight)
        : 0;

  const ticks = sections.map((s) => ({
    id: s.id,
    name: s.name,
    start: toX(s.top),
    end: toX(s.top + s.height),
  }));

  const centre = clamp(scrollY, 0, Math.max(0, range)) + viewportHeight / 2;
  const active = sections.findIndex(
    (s) => centre >= s.top && centre < s.top + s.height,
  );
  // The very bottom of the page: the centre can sit exactly on the last
  // section's end; keep the last section active rather than none.
  const last = sections.length - 1;
  const atEnd =
    active === -1 &&
    last >= 0 &&
    centre === sections[last].top + sections[last].height;

  return { progress, ticks, active: atEnd ? last : active };
}

