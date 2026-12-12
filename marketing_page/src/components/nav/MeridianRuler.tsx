"use client";
import { useEffect, useRef, useState } from "react";
import {
  computeRuler,
  sectionName,
  type RulerSection,
  type RulerTick,
} from "@/lib/ruler";

/** Past this x the active name sits left of the yellow tick, so it never clips. */
const FLIP_AT = 0.88;

type Layout = { ticks: RulerTick[] };

function readSections(): RulerSection[] {
  const out: RulerSection[] = [];
  document.querySelectorAll<HTMLElement>("section[id]").forEach((el) => {
    const name = sectionName(el.id);
    if (!name) return;
    const r = el.getBoundingClientRect();
    out.push({ id: el.id, name, top: r.top + window.scrollY, height: r.height });
  });
  return out;
}

/**
 * The navbar's bottom hairline as a graduated scale (SPEC §3.1).
 * Section ticks sit where the viewport centre reaches each section; the yellow
 * tick travels with scroll progress; the active section's tick grows and its
 * name rides beside the yellow tick, cross-fading on change. Below 768px only
 * the yellow progress line remains.
 */
export default function MeridianRuler({
  onActiveChange,
}: {
  onActiveChange?: (id: string | null) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<Layout>({ ticks: [] });
  const [active, setActive] = useState(-1);
  const onActiveRef = useRef(onActiveChange);
  useEffect(() => {
    onActiveRef.current = onActiveChange;
  }, [onActiveChange]);

  useEffect(() => {
    const track = trackRef.current;
    const needle = needleRef.current;
    const line = lineRef.current;
    if (!track || !needle || !line) return;

    let sections: RulerSection[] = [];
    let trackWidth = 0;
    let raf = 0;
    let lastActive = -2;
    let lastFlip: boolean | null = null;

    const frame = () => {
      raf = 0;
      const docHeight = document.documentElement.scrollHeight;
      const r = computeRuler({
        sections,
        docHeight,
        viewportHeight: window.innerHeight,
        scrollY: window.scrollY,
      });
      needle.style.transform = `translate3d(${(r.progress * trackWidth).toFixed(2)}px,0,0)`;
      line.style.transform = `scaleX(${r.progress.toFixed(4)})`;
      const flip = r.progress > FLIP_AT;
      if (flip !== lastFlip) {
        needle.dataset.flip = flip ? "true" : "false";
        lastFlip = flip;
      }
      if (r.active !== lastActive) {
        lastActive = r.active;
        setActive(r.active);
        onActiveRef.current?.(r.active >= 0 ? sections[r.active].id : null);
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const measure = () => {
      sections = readSections();
      trackWidth = track.clientWidth;
      const { ticks } = computeRuler({
        sections,
        docHeight: document.documentElement.scrollHeight,
        viewportHeight: window.innerHeight,
        scrollY: 0,
      });
      setLayout({ ticks });
      schedule();
    };

    measure();
    // Body size changes (content, fonts, images) and viewport resizes both move ticks.
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    ro.observe(track);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div className="ruler" aria-hidden="true">
      <div className="ruler-hairline" />
      {/* Mobile: the yellow progress line only. */}
      <div ref={lineRef} className="ruler-line md:hidden" />
      <div className="mx-auto hidden h-full max-w-[1320px] px-8 md:block">
        <div ref={trackRef} className="relative h-full">
          {active >= 0 && layout.ticks[active] && (
            <span
              className="ruler-span"
              style={{
                left: `${layout.ticks[active].start * 100}%`,
                width: `${(layout.ticks[active].end - layout.ticks[active].start) * 100}%`,
              }}
            />
          )}
          {layout.ticks.map((t, i) => (
            <span
              key={t.id}
              className="ruler-tick"
              data-active={i === active || undefined}
              style={{ left: `${t.start * 100}%` }}
            />
          ))}
          <div ref={needleRef} className="ruler-needle" data-flip="false">
            <span className="ruler-needle-mark" />
            <span className="ruler-label">
              {layout.ticks.map((t, i) => (
                <span key={t.id} data-active={i === active || undefined}>
                  {t.name}
                </span>
              ))}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
