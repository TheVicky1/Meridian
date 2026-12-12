"use client";
import { useEffect, useRef, useState } from "react";
import { useInView } from "@/hooks/useInView";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { PATH_TIMING, mainPackets, teePackets } from "@/lib/integrate";

const Y_MAIN = 64;
const Y_REC = 168;
const H = 210;
const INSET = 5;
/** Reduced motion: one representative still frame. */
const STILL_T = 6.35;
const POOL = Array.from({ length: PATH_TIMING.pool }, (_, i) => i);

/**
 * SPEC §3.8 — inline proxy and async tee. Requests (signal dots) run
 * agent → proxy → provider; copies (grey dots) peel off the proxy, later, to
 * the recorder. Pauses off-screen; a still frame under reduced motion.
 */
export default function PathDiagram() {
  const wrap = useRef<HTMLDivElement>(null);
  const reqs = useRef<(SVGGElement | null)[]>([]);
  const tees = useRef<(SVGCircleElement | null)[]>([]);
  const [w, setW] = useState(0);
  const inView = useInView(wrap, 0);
  const reduced = useReducedMotion();
  const clock = useRef(STILL_T - 4);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!w) return;
    const x0 = INSET;
    const x1 = w - INSET;
    const draw = (t: number) => {
      const ms = mainPackets(t);
      reqs.current.forEach((g, i) => {
        if (!g) return;
        const p = ms[i];
        g.style.opacity = p ? String(p.alpha) : "0";
        if (p) g.setAttribute("transform", `translate(${(x0 + p.u * (x1 - x0)).toFixed(2)} ${Y_MAIN})`);
      });
      const ts = teePackets(t);
      tees.current.forEach((c, i) => {
        if (!c) return;
        const q = ts[i];
        c.style.opacity = q ? String(q.alpha) : "0";
        if (q) c.setAttribute("cy", (Y_MAIN + q.v * (Y_REC - Y_MAIN)).toFixed(2));
      });
    };

    if (reduced) {
      draw(STILL_T);
      return;
    }
    draw(clock.current);
    if (!inView) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      clock.current += Math.min(0.1, (now - last) / 1000);
      last = now;
      draw(clock.current);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [w, inView, reduced]);

  const cx = Math.round(w / 2);

  return (
    <div ref={wrap} className="relative w-full" style={{ height: H }}>
      <p className="sr-only">
        Request path: your agent calls the Meridian proxy, which forwards to the provider in under
        5 ms. A copy of each call is sent asynchronously to the recorder.
      </p>
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true" className="block overflow-visible">
          <defs>
            <radialGradient id="packet-glow">
              <stop offset="0" stopColor="#F5E614" stopOpacity="0.45" />
              <stop offset="1" stopColor="#F5E614" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* inline path */}
          <line x1={INSET} x2={w - INSET} y1={Y_MAIN} y2={Y_MAIN} stroke="#8C8B84" strokeOpacity="0.55" />
          {/* async tee */}
          <line
            x1={cx}
            x2={cx}
            y1={Y_MAIN + 8}
            y2={Y_REC - 6}
            stroke="#8C8B84"
            strokeOpacity="0.7"
            strokeDasharray="2 4"
          />

          {/* copies */}
          {POOL.map((i) => (
            <circle
              key={`t${i}`}
              ref={(el) => {
                tees.current[i] = el;
              }}
              cx={cx}
              cy={Y_MAIN}
              r={2.5}
              fill="#8C8B84"
              style={{ opacity: 0 }}
            />
          ))}

          {/* nodes */}
          <rect x={INSET - 3.5} y={Y_MAIN - 3.5} width={7} height={7} fill="#F5F4EF" />
          <rect x={w - INSET - 3.5} y={Y_MAIN - 3.5} width={7} height={7} fill="#F5F4EF" />
          <rect x={cx - 3.5} y={Y_REC - 3.5} width={7} height={7} fill="#050505" stroke="#8C8B84" />

          {/* requests */}
          {POOL.map((i) => (
            <g
              key={`r${i}`}
              ref={(el) => {
                reqs.current[i] = el;
              }}
              style={{ opacity: 0 }}
            >
              <circle r={11} fill="url(#packet-glow)" />
              <circle r={3} fill="#F5E614" />
            </g>
          ))}

          {/* proxy, drawn over the packets that pass through it */}
          <rect x={cx - 6} y={Y_MAIN - 6} width={12} height={12} fill="#050505" stroke="#F5E614" strokeWidth={1.5} />

          <text x={cx} y={Y_MAIN - 40} textAnchor="middle" className="fill-paper text-[14px]">
            meridian proxy
          </text>
          <text x={cx} y={Y_MAIN - 18} textAnchor="middle" className="fill-signal font-mono text-[12px]">
            &lt; 5 ms
          </text>
          <text x={INSET - 3.5} y={Y_MAIN + 30} className="fill-paper text-[14px]">
            your agent
          </text>
          <text x={w - INSET + 3.5} y={Y_MAIN + 30} textAnchor="end" className="fill-paper text-[14px]">
            provider
          </text>
          <text x={cx} y={Y_REC + 30} textAnchor="middle" className="fill-fog text-[14px]">
            recorder
          </text>
        </svg>
      )}
    </div>
  );
}
