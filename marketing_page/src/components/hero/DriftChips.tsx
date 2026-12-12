"use client";
import { type RefObject, useEffect, useRef } from "react";
import type { ChipAnchors } from "./TransitCanvas";

type Bullet = {
  side: "left" | "right";
  yFrac: number; // vertical offset relative to globe radius (-1..1)
  label: string;
  value: string;
  tone: "drift" | "signal" | "paper";
};

const BULLETS: Bullet[] = [
  { side: "left", yFrac: -0.44, label: "files read / edit", value: "6.6 → 2.0", tone: "drift" },
  { side: "left", yFrac: -0.14, label: "thinking length", value: "−70%", tone: "drift" },
  { side: "right", yFrac: -0.34, label: "drift confidence", value: "99.2%", tone: "signal" },
  { side: "right", yFrac: 0.08, label: "proxy overhead", value: "< 5 ms", tone: "paper" },
];

export type DriftChipsApi = { update: (anchors: ChipAnchors, p: number) => void };

/**
 * Editorial bullet callouts flanking the left and right sides of the 3D globe.
 * Positioned imperatively from the globe's pixel center & radius, and revealed
 * smoothly once the swirling dots finish forming the sphere.
 */
export default function DriftChips({
  apiRef,
  reducedMotion,
}: {
  apiRef: RefObject<DriftChipsApi | null>;
  reducedMotion: boolean;
}) {
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const lineRefs = useRef<(SVGLineElement | null)[]>([]);
  const dotRefs = useRef<(SVGCircleElement | null)[]>([]);

  useEffect(() => {
    let shown = reducedMotion;

    apiRef.current = {
      update(anchors) {
        const cx = anchors[0];
        const cy = anchors[1];
        const r = anchors[2];
        const form = anchors[3];
        const vw = window.innerWidth;
        const wide = vw >= 900;

        if (!shown && (reducedMotion || form >= 0.92)) {
          shown = true;
        }

        for (let i = 0; i < BULLETS.length; i++) {
          const el = itemRefs.current[i];
          const line = lineRefs.current[i];
          const dot = dotRefs.current[i];
          if (!el || !line || !dot) continue;

          if (!wide || r < 40) {
            el.style.opacity = "0";
            el.style.pointerEvents = "none";
            line.style.opacity = "0";
            dot.style.opacity = "0";
            continue;
          }

          const b = BULLETS[i];
          const isLeft = b.side === "left";
          const y = cy + b.yFrac * r;
          const rimOffset = Math.sqrt(Math.max(0.15, 1 - b.yFrac * b.yFrac)) * r;
          const anchorX = isLeft ? cx - rimOffset * 0.88 : cx + rimOffset * 0.88;
          const stem = isLeft ? -46 : 46;
          const labelX = anchorX + stem;

          // Keep inside viewport bounds cleanly
          const clampedX = isLeft
            ? Math.max(200, labelX)
            : Math.min(vw - 200, labelX);

          el.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
          el.toggleAttribute("data-on", shown);
          el.style.pointerEvents = shown ? "auto" : "none";
          el.style.opacity = "";

          line.setAttribute("x1", anchorX.toFixed(1));
          line.setAttribute("y1", y.toFixed(1));
          line.setAttribute("x2", (clampedX + (isLeft ? 10 : -10)).toFixed(1));
          line.setAttribute("y2", y.toFixed(1));
          line.style.opacity = shown ? "0.42" : "0";

          dot.setAttribute("cx", anchorX.toFixed(1));
          dot.setAttribute("cy", y.toFixed(1));
          dot.style.opacity = shown ? "1" : "0";
        }
      },
    };
  }, [apiRef, reducedMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
      <svg className="absolute inset-0 h-full w-full">
        {BULLETS.map((b, i) => (
          <g key={b.label}>
            <line
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              stroke={
                b.tone === "drift"
                  ? "var(--color-drift)"
                  : b.tone === "signal"
                    ? "var(--color-signal)"
                    : "var(--color-paper)"
              }
              strokeWidth={1}
              style={{ opacity: 0, transition: `opacity 0.6s var(--ease-out) ${i * 110}ms` }}
            />
            <circle
              ref={(el) => {
                dotRefs.current[i] = el;
              }}
              r={2.5}
              fill={
                b.tone === "drift"
                  ? "var(--color-drift)"
                  : b.tone === "signal"
                    ? "var(--color-signal)"
                    : "var(--color-paper)"
              }
              style={{ opacity: 0, transition: `opacity 0.5s var(--ease-out) ${i * 110}ms` }}
            />
          </g>
        ))}
      </svg>

      {BULLETS.map((b, i) => {
        const isLeft = b.side === "left";
        return (
          <div
            key={b.label}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            data-side={b.side}
            style={{ transitionDelay: `${i * 110}ms` }}
            className={`hero-bullet absolute top-0 left-0 flex items-center gap-3 ${
              isLeft ? "-translate-x-full flex-row-reverse text-right" : "text-left"
            }`}
          >
            <span
              className={`size-2 shrink-0 rounded-full ${
                b.tone === "drift"
                  ? "bg-drift shadow-[0_0_10px_rgba(255,74,61,0.75)]"
                  : b.tone === "signal"
                    ? "bg-signal shadow-[0_0_10px_rgba(245,230,20,0.75)]"
                    : "bg-paper shadow-[0_0_8px_rgba(245,244,239,0.55)]"
              }`}
            />
            <div className="drift-chip rounded-md border border-rule-night/90 px-3.5 py-2">
              <p className="font-mono text-[11px] tracking-[0.04em] uppercase text-fog">
                {b.label}
              </p>
              <p
                className={`mt-0.5 font-mono text-[16px] font-medium tabular-nums ${
                  b.tone === "drift"
                    ? "text-drift"
                    : b.tone === "signal"
                      ? "text-signal"
                      : "text-paper"
                }`}
              >
                {b.value}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
