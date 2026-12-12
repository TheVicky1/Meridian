"use client";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { AXES, type Effort } from "@/lib/figureData";
import { BASELINE_FRACTION, axisPoint, interpolatePolygon, normalise, polygonPath } from "@/lib/radar";
import { easeOut } from "@/lib/scroll";

const W = 520;
const H = 460;
const CX = W / 2;
const CY = H / 2;
const R = 172;
const N = AXES.length;
const RINGS = [0.25, 0.5, 0.75, 1];
const LABEL_GAP = 16;
const MORPH_MS = 800;

const fractions = (e: Effort) => AXES.map((a) => normalise(e === "high" ? a.high : a.medium, a.high));
const SHAPES: Record<Effort, number[]> = { high: fractions("high"), medium: fractions("medium") };
const BASELINE = AXES.map(() => BASELINE_FRACTION);

/** Overlay position (HTML) for a drawing point, scaled about the centre by `--rk` like the plot. */
const posX = (x: number) => `calc(50% + var(--rk) * ${((x - CX) / W) * 100}%)`;
const posY = (y: number) => `calc(50% + var(--rk) * ${((y - CY) / H) * 100}%)`;
const vertex = (i: number, f: number) => axisPoint(i, N, f * R, CX, CY);

/** Label anchor: hang the text outward from its axis end. */
function labelStyle(i: number) {
  const a = -Math.PI / 2 + (2 * Math.PI * i) / N;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const p = axisPoint(i, N, R + LABEL_GAP, CX, CY);
  const tx = c > 0.3 ? "0%" : c < -0.3 ? "-100%" : "-50%";
  const ty = s < -0.3 ? "-100%" : s > 0.3 ? "0%" : "-50%";
  const align = c > 0.3 ? "left" : c < -0.3 ? "right" : "center";
  return {
    left: posX(p.x),
    top: posY(p.y),
    transform: `translate(${tx}, ${ty})`,
    textAlign: align as "left" | "right" | "center",
  };
}

/** Tooltip side: open away from the centre so it stays inside the figure. */
const tipSide = (i: number) => {
  const c = Math.cos(-Math.PI / 2 + (2 * Math.PI * i) / N);
  return c > 0.3 ? "right" : c < -0.3 ? "left" : "center";
};
/** The top vertex opens its tooltip downward: above it sits the axis label and the frame edge. */
const tipBelow = (i: number) => Math.sin(-Math.PI / 2 + (2 * Math.PI * i) / N) < -0.8;

/**
 * SPEC §3.7 radar: 8 behaviour axes, baseline (dashed signal + faint signal fill) vs
 * current (paper on `high`, drift on `medium`). The polygon morphs over 0.8s via rAF
 * on refs; reduced motion switches instantly. The SVG is aria-hidden; a visually
 * hidden table carries the data, and each vertex is a focusable tooltip target.
 */
export default function Radar({ effort, reduced }: { effort: Effort; reduced: boolean }) {
  const pathRef = useRef<SVGPathElement>(null);
  const vertexRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hitRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const shown = useRef<number[]>(SHAPES.high);
  const [active, setActive] = useState<number | null>(null);
  const [focusIdx, setFocusIdx] = useState(0);
  const medium = effort === "medium";

  useEffect(() => {
    const apply = (fr: number[]) => {
      shown.current = fr;
      pathRef.current?.setAttribute("d", polygonPath(fr, R, CX, CY));
      fr.forEach((f, i) => {
        const p = vertex(i, f);
        const v = vertexRefs.current[i];
        if (v) {
          v.style.left = posX(p.x);
          v.style.top = posY(p.y);
        }
      });
    };
    const from = shown.current;
    const to = SHAPES[effort];
    if (reduced) {
      apply(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / MORPH_MS);
      apply(interpolatePolygon(from, to, easeOut(t)));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [effort, reduced]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let k: number;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") k = (i + 1) % N;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") k = (i - 1 + N) % N;
    else if (e.key === "Escape") {
      setActive(null);
      return;
    } else return;
    e.preventDefault();
    setFocusIdx(k);
    hitRefs.current[k]?.focus();
  };

  const current = (i: number) => (medium ? AXES[i].mediumText : AXES[i].highText);

  return (
    <div>
      <ul className="radar-legend" aria-hidden>
        <li>
          <svg width="28" height="10" className="flex-none">
            <rect x="0" y="1" width="28" height="8" className="radar-baseline-fill" />
            <line x1="0" y1="5" x2="28" y2="5" className="radar-baseline-stroke" />
          </svg>
          Baseline · high effort
        </li>
        <li>
          <svg width="28" height="10" className="flex-none">
            <line x1="0" y1="5" x2="28" y2="5" className="radar-current" data-effort={effort} />
          </svg>
          Current
        </li>
      </ul>

      <div className="radar-frame" style={{ aspectRatio: `${W} / ${H}` }}>
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <g className="radar-plot" style={{ transformOrigin: `${CX}px ${CY}px` }}>
            {RINGS.map((r) => (
              <path key={r} d={polygonPath(BASELINE.map(() => r), R, CX, CY)} className="radar-ring" />
            ))}
            {AXES.map((a, i) => {
              const p = vertex(i, 1);
              return <line key={a.label} x1={CX} y1={CY} x2={p.x} y2={p.y} className="radar-ring" />;
            })}
            <path d={polygonPath(BASELINE, R, CX, CY)} className="radar-baseline-fill" />
            <path
              ref={pathRef}
              d={polygonPath(SHAPES.high, R, CX, CY)}
              className="radar-current"
              data-effort={effort}
            />
            <path d={polygonPath(BASELINE, R, CX, CY)} className="radar-baseline-stroke" />
          </g>
        </svg>

        {AXES.map((a, i) => {
          const flagged = medium && a.flagged;
          return (
            <span key={a.label} className="radar-label" data-flagged={flagged || undefined} style={labelStyle(i)} aria-hidden>
              {a.label}
              <span className="radar-shift">{flagged ? " ▼" : ""}</span>
            </span>
          );
        })}

        {/* Vertex overlay in CSS px (constant-size dots whatever the plot scale).
            Hit targets show from md up; on phones the vertices sit too close for
            24px targets, so the visually hidden table carries the values. */}
        <div role="group" aria-label="Behaviour axes">
          {AXES.map((a, i) => {
            const p = vertex(i, SHAPES.high[i]);
            const text = `${a.highText} → ${current(i)}`;
            return (
              <div
                key={a.label}
                ref={(el) => {
                  vertexRefs.current[i] = el;
                }}
                className="radar-vertex"
                style={{ left: posX(p.x), top: posY(p.y) }}
              >
                <span className="radar-flag" data-on={(medium && a.flagged) || undefined} aria-hidden />
                <span className="radar-hover" data-on={active === i || undefined} aria-hidden />
                <button
                  ref={(el) => {
                    hitRefs.current[i] = el;
                  }}
                  type="button"
                  className="radar-hit"
                  tabIndex={i === focusIdx ? 0 : -1}
                  aria-label={`${a.label} ${text}`}
                  onPointerEnter={() => setActive(i)}
                  onPointerLeave={() => setActive((v) => (v === i ? null : v))}
                  onFocus={() => {
                    setFocusIdx(i);
                    setActive(i);
                  }}
                  onBlur={() => setActive((v) => (v === i ? null : v))}
                  onKeyDown={(e) => onKeyDown(e, i)}
                />
                {active === i && (
                  <span className="radar-tip" data-side={tipSide(i)} data-below={tipBelow(i) || undefined} aria-hidden>
                    <span className="block text-fog">{a.label}</span>
                    <span className="font-mono text-paper">{text}</span>
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="sr-only">
        <table>
          <caption>Behaviour fingerprint: baseline at high effort and current at {effort} effort</caption>
          <thead>
            <tr>
              <th scope="col">Axis</th>
              <th scope="col">Baseline</th>
              <th scope="col">Current</th>
            </tr>
          </thead>
          <tbody>
            {AXES.map((a, i) => (
              <tr key={a.label}>
                <th scope="row">{a.label}</th>
                <td>{a.highText}</td>
                <td>
                  {current(i)}
                  {medium && a.flagged ? " (shifted)" : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
