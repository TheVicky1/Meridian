"use client";
import { type RefObject, useEffect, useRef } from "react";
import { chipReveal } from "@/lib/particles";
import type { ChipAnchors } from "./TransitCanvas";

const CHIPS = [
  { label: "files read / edit", value: "6.6 → 2.0", tone: "drift" },
  { label: "thinking length", value: "−70%", tone: "drift" },
  { label: "drift confidence", value: "99.2%", tone: "signal" },
] as const;

export type DriftChipsApi = { update: (anchors: ChipAnchors, p: number) => void };

const GAP = 44; // anchor → chip column, px
const MARGIN = 20;
const STEM = 14; // narrow screens: anchor → chip top, px

/**
 * The three data chips anchored to the drifted meridian (SPEC §3.2), joined by
 * 1px leader lines. Positioned imperatively from the canvas's per-frame
 * anchors — no React renders while scrolling.
 */
export default function DriftChips({
  apiRef,
  reducedMotion,
}: {
  apiRef: RefObject<DriftChipsApi | null>;
  reducedMotion: boolean;
}) {
  const chipRefs = useRef<(HTMLDivElement | null)[]>([]);
  const lineRefs = useRef<(SVGLineElement | null)[]>([]);
  const ringRefs = useRef<(SVGCircleElement | null)[]>([]);

  useEffect(() => {
    const last = new Float32Array(3).fill(-1);
    const cw = new Float32Array(3);
    const chh = new Float32Array(3);
    // Chip sizes change only on font load or resize: measure then, not per frame.
    let dirty = true;
    let lastAnchors: ChipAnchors | null = null;
    let lastP = 0;
    const ro = new ResizeObserver(() => {
      dirty = true;
      // A held frame (paused / reduced motion) must still follow a font swap.
      if (lastAnchors) apiRef.current?.update(lastAnchors, lastP);
    });
    chipRefs.current.forEach((c) => c && ro.observe(c));
    apiRef.current = {
      update(anchors, p) {
        lastAnchors = anchors;
        lastP = p;
        const chips = chipRefs.current;
        const visible = anchors[6] === 1;
        const vw = window.innerWidth;
        let maxW = 0;
        let ax = -Infinity;
        let minAx = Infinity;
        if (dirty) {
          dirty = false;
          for (let i = 0; i < 3; i++) {
            cw[i] = chips[i]?.offsetWidth ?? 0;
            chh[i] = chips[i]?.offsetHeight ?? 0;
          }
        }
        for (let i = 0; i < 3; i++) {
          maxW = Math.max(maxW, cw[i]);
          ax = Math.max(ax, anchors[i * 2]);
          minAx = Math.min(minAx, anchors[i * 2]);
        }
        // One aligned column right of the line if it fits, else left of it.
        // Narrow screens: each chip hangs just below its anchor on a short stem.
        let mode: 1 | -1 | 0 = 1;
        let colX = ax + GAP;
        if (colX + maxW > vw - MARGIN) {
          if (minAx - GAP - maxW >= MARGIN) {
            mode = -1;
            colX = minAx - GAP - maxW;
          } else {
            mode = 0;
          }
        }
        for (let i = 0; i < 3; i++) {
          const chip = chips[i];
          const ln = lineRefs.current[i];
          const ring = ringRefs.current[i];
          if (!chip || !ln || !ring) continue;
          const r = visible ? (reducedMotion ? 1 : chipReveal(p, i)) : 0;
          const x = anchors[i * 2];
          const y = anchors[i * 2 + 1];
          let left: number;
          let top: number;
          let ex: number;
          let ey: number;
          if (mode === 0) {
            left = Math.max(MARGIN, Math.min(x - 28, vw - MARGIN - cw[i]));
            top = y + STEM;
            ex = x;
            ey = top;
          } else {
            left = mode === 1 ? colX : colX + maxW - cw[i];
            top = y - chh[i] / 2;
            ex = mode === 1 ? left : left + cw[i];
            ey = y;
          }
          chip.style.transform = `translate3d(${left.toFixed(1)}px, ${top.toFixed(1)}px, 0)`;
          if (r !== last[i]) {
            chip.style.opacity = String(r);
            chip.style.filter = r < 1 ? `blur(${((1 - r) * 6).toFixed(2)}px)` : "none";
            ring.style.opacity = String(Math.min(1, r * 2));
            last[i] = r;
          }
          const k = Math.min(1, r * 1.6);
          ln.setAttribute("x1", x.toFixed(1));
          ln.setAttribute("y1", y.toFixed(1));
          ln.setAttribute("x2", (x + (ex - x) * k).toFixed(1));
          ln.setAttribute("y2", (y + (ey - y) * k).toFixed(1));
          ln.style.opacity = r > 0 ? "1" : "0";
          ring.setAttribute("cx", x.toFixed(1));
          ring.setAttribute("cy", y.toFixed(1));
        }
      },
    };
    return () => {
      ro.disconnect();
      apiRef.current = null;
    };
  }, [apiRef, reducedMotion]);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      <svg className="absolute inset-0 h-full w-full overflow-visible">
        {CHIPS.map((c, i) => (
          <g key={c.label}>
            <line
              ref={(el) => {
                lineRefs.current[i] = el;
              }}
              stroke="rgba(245,244,239,0.42)"
              strokeWidth={1}
              style={{ opacity: 0 }}
            />
            <circle
              ref={(el) => {
                ringRefs.current[i] = el;
              }}
              r={3.5}
              fill="none"
              stroke={c.tone === "signal" ? "#F5E614" : "#FF4A3D"}
              strokeWidth={1}
              style={{ opacity: 0 }}
            />
          </g>
        ))}
      </svg>
      {CHIPS.map((c, i) => (
        <div
          key={c.label}
          ref={(el) => {
            chipRefs.current[i] = el;
          }}
          className="drift-chip absolute left-0 top-0 inline-flex items-center gap-3 whitespace-nowrap rounded-full border border-rule-night px-3 py-[5px] font-mono text-[12px] leading-[18px]"
          style={{ opacity: 0 }}
        >
          <span className="text-fog">{c.label}</span>
          <span className={c.tone === "signal" ? "text-signal" : "text-drift"}>
            {c.value}
          </span>
        </div>
      ))}
    </div>
  );
}
