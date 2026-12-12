"use client";
import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import {
  type Incident,
  dateToX,
  lengthAtX,
  leaderPath,
  polylineLength,
  traceGeometry,
  yAtX,
} from "@/lib/seismo";

export type EvidenceIncident = Incident & {
  /** e.g. "Jul 2023" */
  when: string;
  who: string;
  figure: string;
  caption: string;
  quote?: ReactNode;
  emphasis?: boolean;
};

const YEARS = ["2024", "2025", "2026"];
const QUARTERS = ["2023-10", "2024-04", "2024-07", "2024-10", "2025-04", "2025-07", "2025-10", "2026-04"];
/** Same breakpoint as Tailwind `lg`, which lays out the columns. */
const DESKTOP_QUERY = "(min-width: 1024px)";
const LABEL_BAND = 28;
const LEADER_BAND = 56;
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * SPEC §3.4 seismograph. The trace's dash offset is scrubbed imperatively from
 * scroll progress: a track element runs from 80vh above the chart to 65vh below
 * its top, so drawing starts when the chart's top crosses 80% of the viewport
 * and completes when it reaches 35%.
 */
export default function Seismograph({ incidents }: { incidents: EvidenceIncident[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const glowPathRef = useRef<SVGPathElement>(null);
  const playheadRef = useRef<SVGGElement>(null);
  const playheadDotRef = useRef<SVGCircleElement>(null);
  const playheadHaloRef = useRef<SVGCircleElement>(null);
  const markerRefs = useRef<(SVGGElement | null)[]>([]);
  const leaderRefs = useRef<(SVGPathElement | null)[]>([]);
  const colRefs = useRef<(HTMLLIElement | null)[]>([]);
  const reducedMotion = useReducedMotion();
  const { progressRef, subscribe } = useScrollProgress(trackRef);
  const [hovered, setHovered] = useState<number | null>(null);

  const [box, setBox] = useState({ width: 1256, cols: [0, 320, 640, 960] });
  // Geometry only: first paint is laid out by CSS (`lg`), so SSR is right at any width.
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const height = isDesktop ? 200 : 128;

  const geom = useMemo(() => {
    const { points, excursions } = traceGeometry(incidents, box.width, height);
    const d = points.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("");
    return { points, excursions, d, total: polylineLength(points) };
  }, [incidents, box.width, height]);
  const geomRef = useRef(geom);
  geomRef.current = geom;

  // Measure the chart width and the column left edges.
  useIsoLayoutEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const measure = () => {
      const r = wrap.getBoundingClientRect();
      const cols = colRefs.current.map((li) => (li ? li.getBoundingClientRect().left - r.left : 0));
      const width = Math.round(r.width);
      setBox((b) =>
        b.width === width && b.cols.every((c, k) => Math.abs(c - cols[k]) < 0.5) ? b : { width, cols },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  const apply = useCallback(
    (p: number) => {
      const g = geomRef.current;
      const path = pathRef.current;
      if (!path) return;
      const maxX = g.points[g.points.length - 1]?.x ?? 0;
      const x = p * maxX;
      const offset = `${g.total - lengthAtX(g.points, x)}`;
      path.style.strokeDashoffset = offset;
      if (glowPathRef.current) {
        glowPathRef.current.style.strokeDashoffset = offset;
      }

      const playhead = playheadRef.current;
      if (playhead) {
        const y = yAtX(g.points, x);
        playhead.style.transform = `translateX(${x.toFixed(1)}px)`;
        playheadDotRef.current?.setAttribute("cy", y.toFixed(1));
        playheadHaloRef.current?.setAttribute("cy", y.toFixed(1));
        playhead.toggleAttribute("data-active", !reducedMotion && p > 0.01 && p < 0.995);
      }

      g.excursions.forEach((e, k) => {
        const on = p >= 1 || x >= e.x;
        markerRefs.current[k]?.toggleAttribute("data-on", on);
        leaderRefs.current[k]?.toggleAttribute("data-on", on);
        colRefs.current[k]?.toggleAttribute("data-on", on);
      });
    },
    [reducedMotion],
  );

  // Re-apply after geometry changes (resize) and on every scroll tick.
  useIsoLayoutEffect(() => {
    apply(reducedMotion ? 1 : progressRef.current);
  }, [geom, reducedMotion, apply, progressRef]);
  useEffect(() => {
    if (reducedMotion) return;
    return subscribe(apply);
  }, [reducedMotion, subscribe, apply]);

  const mid = height / 2;
  const svgH = height + LABEL_BAND;

  return (
    <div ref={wrapRef} className="relative" data-hovering={hovered !== null ? "" : undefined}>
      <div
        ref={trackRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-[-80vh] h-[145vh]"
      />
      <svg
        aria-hidden="true"
        className="block h-[156px] w-full overflow-visible lg:h-[228px]"
        viewBox={`0 0 ${box.width} ${svgH}`}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="seismo-trace-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="var(--color-paper)" />
            <stop offset="56%" stopColor="var(--color-paper)" />
            <stop offset="78%" stopColor="var(--color-signal)" />
            <stop offset="100%" stopColor="var(--color-drift)" />
          </linearGradient>
          <linearGradient id="seismo-beam-signal" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-signal)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--color-signal)" stopOpacity="0.16" />
            <stop offset="100%" stopColor="var(--color-signal)" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="seismo-beam-drift" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-drift)" stopOpacity="0" />
            <stop offset="50%" stopColor="var(--color-drift)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--color-drift)" stopOpacity="0" />
          </linearGradient>
          <filter id="seismo-glow" x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Subtle calibrated horizontal grid lines */}
        <line
          x1={0}
          x2={box.width}
          y1={mid - height * 0.25}
          y2={mid - height * 0.25}
          className="stroke-rule-night"
          strokeOpacity={0.65}
          strokeDasharray="2 6"
          strokeWidth={1}
        />
        <line
          x1={0}
          x2={box.width}
          y1={mid + height * 0.25}
          y2={mid + height * 0.25}
          className="stroke-rule-night"
          strokeOpacity={0.65}
          strokeDasharray="2 6"
          strokeWidth={1}
        />

        {/* Quarterly baseline ticks */}
        {QUARTERS.map((q) => {
          const x = dateToX(q, box.width);
          return (
            <line
              key={q}
              x1={x}
              x2={x}
              y1={mid - 4}
              y2={mid + 4}
              className="stroke-rule-night"
              strokeWidth={1}
            />
          );
        })}

        {YEARS.map((y) => {
          const x = dateToX(`${y}-01-01`, box.width);
          return (
            <g key={y}>
              <line x1={x} x2={x} y1={0} y2={svgH - 6} className="stroke-rule-night" strokeWidth={1} />
              <text
                x={x + 6}
                y={svgH - 8}
                className="fill-fog font-mono"
                fontSize={12}
              >
                {y}
              </text>
            </g>
          );
        })}

        <line x1={0} x2={box.width} y1={mid} y2={mid} className="stroke-fog" strokeOpacity={0.45} strokeWidth={1} />

        {geom.excursions.map((e, k) => {
          const below = mid + (mid - e.y) * 0.82 + 8;
          const isEmphasis = Boolean(incidents[k].emphasis);
          const isActive = hovered === k;
          return (
            <g
              key={incidents[k].date}
              ref={(el) => {
                markerRefs.current[k] = el;
              }}
              className="seismo-marker"
              data-emphasis={isEmphasis ? "" : undefined}
              data-active={isActive ? "" : undefined}
            >
              <rect
                x={e.x - 16}
                y={0}
                width={32}
                height={height}
                fill={isEmphasis ? "url(#seismo-beam-drift)" : "url(#seismo-beam-signal)"}
                className="seismo-beam"
              />
              <line
                x1={e.x}
                x2={e.x}
                y1={below}
                y2={svgH}
                className="seismo-event"
                strokeWidth={1}
              />
              <circle cx={e.x} cy={e.y} r={isEmphasis ? 7 : 5} className="seismo-ring seismo-ring-1" />
              <circle cx={e.x} cy={e.y} r={isEmphasis ? 7 : 5} className="seismo-ring seismo-ring-2" />
              <circle
                cx={e.x}
                cy={e.y}
                r={isEmphasis ? 5.5 : 4}
                className="seismo-dot"
                stroke="var(--color-night)"
                strokeWidth={1.5}
              />
            </g>
          );
        })}

        {/* Soft luminous echo under the main trace */}
        <path
          ref={glowPathRef}
          d={geom.d}
          fill="none"
          stroke="url(#seismo-trace-grad)"
          className="seismo-trace seismo-trace-glow"
          strokeWidth={4}
          strokeOpacity={0.28}
          strokeLinejoin="round"
          strokeLinecap="round"
          filter="url(#seismo-glow)"
          strokeDasharray={`${geom.total} ${geom.total}`}
          style={{ "--seismo-total": geom.total } as CSSProperties}
        />

        <path
          ref={pathRef}
          d={geom.d}
          fill="none"
          stroke="url(#seismo-trace-grad)"
          className="seismo-trace"
          strokeWidth={1.6}
          strokeLinejoin="round"
          strokeLinecap="round"
          strokeDasharray={`${geom.total} ${geom.total}`}
          style={{ "--seismo-total": geom.total } as CSSProperties}
        />

        {/* Live scanning playhead */}
        <g ref={playheadRef} className="seismo-playhead">
          <line x1={0} x2={0} y1={8} y2={svgH - 22} className="seismo-playhead-line" strokeWidth={1} />
          <circle ref={playheadHaloRef} cx={0} cy={mid} r={9} className="seismo-playhead-halo" />
          <circle ref={playheadDotRef} cx={0} cy={mid} r={3.5} className="seismo-playhead-dot" />
        </g>
      </svg>

      {/* Desktop: leaders carry each marker's x down to its column. */}
      <svg
        aria-hidden="true"
        className="hidden h-14 w-full lg:block"
        viewBox={`0 0 ${box.width} ${LEADER_BAND}`}
        preserveAspectRatio="none"
      >
        {geom.excursions.map((e, k) => (
          <path
            key={incidents[k].date}
            ref={(el) => {
              leaderRefs.current[k] = el;
            }}
            d={leaderPath(e.x, box.cols[k] ?? e.x, 12 + k * 10, LEADER_BAND)}
            fill="none"
            className="seismo-leader"
            data-emphasis={incidents[k].emphasis ? "" : undefined}
            data-active={hovered === k ? "" : undefined}
            strokeWidth={1}
          />
        ))}
      </svg>

      <ol className="mt-10 grid grid-cols-1 gap-4 lg:mt-0 lg:grid-cols-4 lg:gap-x-5">
        {incidents.map((inc, k) => (
          <li
            key={inc.date}
            ref={(el) => {
              colRefs.current[k] = el;
            }}
            tabIndex={0}
            data-emphasis={inc.emphasis ? "" : undefined}
            data-active={hovered === k ? "" : undefined}
            onMouseEnter={() => setHovered(k)}
            onMouseLeave={() => setHovered(null)}
            onFocus={() => setHovered(k)}
            onBlur={() => setHovered(null)}
            className="seismo-card group relative border-t border-rule-night/80 px-4 pt-5 pb-4 transition-colors duration-300 hover:bg-surface/60 focus-visible:outline-none"
          >
            <span aria-hidden="true" className="seismo-card-bar" />
            <p className="flex items-center gap-2 text-[13px] leading-5">
              <span
                aria-hidden="true"
                className={`inline-block size-1.5 rounded-full transition-transform duration-300 group-hover:scale-125 ${
                  inc.emphasis ? "bg-drift" : "bg-signal"
                }`}
              />
              <span className="font-mono text-[12px] text-paper/90">{inc.when}</span>
              <span className="text-fog">· {inc.who}</span>
            </p>
            <div className="mt-4 flex items-end lg:min-h-[44px] xl:min-h-[52px]">
              <p
                className={`whitespace-nowrap font-medium leading-[0.98] tracking-[-0.035em] transition-transform duration-300 group-hover:translate-x-0.5 ${
                  inc.emphasis
                    ? "text-[42px] text-drift lg:text-[40px] xl:text-[50px]"
                    : "text-[34px] text-paper lg:text-[30px] xl:text-[38px]"
                }`}
                style={{ fontStretch: "88%" }}
              >
                {inc.figure}
              </p>
            </div>
            <p className="mt-2.5 text-[13.5px] text-fog transition-colors duration-300 group-hover:text-paper/85">
              {inc.caption}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
