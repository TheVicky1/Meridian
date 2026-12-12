"use client";
import { useEffect, useRef, useState } from "react";
import { useInView } from "@/hooks/useInView";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { watchDevicePixelRatio } from "@/lib/dpr";

type FlowRow = {
  id: string;
  time: string;
  endpoint: string;
  provider: string;
  before: string;
  highlight: string;
  status: string;
  tone: "pass" | "drift" | "safe";
};

const ROWS: FlowRow[] = [
  {
    id: "openai",
    time: "0841",
    endpoint: '> POST /v1/chat/completions  {"model":"gpt-4o"}',
    provider: "OpenAI · gpt-4o",
    before: "Tool schema valid · ",
    highlight: "3.2 ms overhead",
    status: "Passed",
    tone: "pass",
  },
  {
    id: "anthropic",
    time: "0842",
    endpoint: '> POST /v1/messages  {"model":"claude-sonnet-4"}',
    provider: "Anthropic · sonnet-4",
    before: "File reads dropped ",
    highlight: "6.6 → 2.0 per edit",
    status: "Drift caught",
    tone: "drift",
  },
  {
    id: "gemini",
    time: "0843",
    endpoint: "> POST /v1beta/models/gemini-2.5-pro",
    provider: "Gemini · 2.5-pro",
    before: "API keys ",
    highlight: "read in memory, never stored",
    status: "Fail-open",
    tone: "safe",
  },
];

const ROW_COUNT = ROWS.length;
const ROW_DUR = 3.1; // seconds per row: type (1.2s) -> strike + burst (0.7s) -> settle (1.2s)
const HOLD_DUR = 2.0; // pause with all 3 cracked & revealed before looping
const TOTAL_CYCLE = ROW_COUNT * ROW_DUR + HOLD_DUR;
const TYPE_DUR = 1.15;
const BEAM_DUR = 0.28;
const HIT_AT = TYPE_DUR + BEAM_DUR;
const GLASS_W = 30;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type FractureSeg = { x1: number; y1: number; x2: number; y2: number; w: number; a: number };
type FractureArc = { r: number; a0: number; a1: number; a: number };
type GlassCrack = { segs: FractureSeg[]; arcs: FractureArc[] };

function buildGlassCrack(seed: number): GlassCrack {
  const rand = mulberry32(seed);
  const segs: FractureSeg[] = [];
  const arcs: FractureArc[] = [];
  const rays = 11;

  for (let i = 0; i < rays; i++) {
    const baseAngle = (Math.PI * 2 * i) / rays + (rand() - 0.5) * 0.35;
    let cx = 0;
    let cy = 0;
    let angle = baseAngle;
    const steps = 3 + Math.floor(rand() * 3);
    for (let s = 0; s < steps; s++) {
      const len = 4.5 + rand() * 7.5;
      angle += (rand() - 0.5) * 0.55;
      const nx = cx + Math.cos(angle) * len;
      const ny = cy + Math.sin(angle) * len;
      segs.push({
        x1: cx,
        y1: cy,
        x2: nx,
        y2: ny,
        w: Math.max(0.45, 1.05 - s * 0.18),
        a: Math.max(0.25, 0.9 - s * 0.16),
      });
      if (s === 1 && rand() > 0.45) {
        const ba = angle + (rand() > 0.5 ? 0.65 : -0.65);
        const bl = 4 + rand() * 5;
        segs.push({
          x1: nx,
          y1: ny,
          x2: nx + Math.cos(ba) * bl,
          y2: ny + Math.sin(ba) * bl,
          w: 0.45,
          a: 0.45,
        });
      }
      cx = nx;
      cy = ny;
    }
  }

  for (let k = 0; k < 4; k++) {
    const r = 5 + k * 4.5 + rand() * 2;
    const a0 = rand() * Math.PI * 2;
    const a1 = a0 + 0.7 + rand() * 1.3;
    arcs.push({ r, a0, a1, a: 0.55 - k * 0.1 });
  }

  return { segs, arcs };
}

const CRACKS: GlassCrack[] = [
  buildGlassCrack(0x101a),
  buildGlassCrack(0x204b),
  buildGlassCrack(0x309c),
];

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  rgb: string;
};

type RowVisual = {
  chars: number;
  cursor: boolean;
  fired: boolean;
  revealed: boolean;
};

const INITIAL_VISUALS: RowVisual[] = ROWS.map((r) => ({
  chars: r.endpoint.length,
  cursor: false,
  fired: true,
  revealed: true,
}));

/**
 * Hamming-style sequential proxy interception:
 * 1) Types out each request with a block cursor,
 * 2) Fires a glowing beam + particle spray into the tempered-glass proxy barrier,
 * 3) Etches a realistic spiderweb dent on impact & reveals the right-hand outcome.
 */
export default function ProxyFlow() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inView = useInView(stageRef, 0.15);
  const reduced = useReducedMotion();
  const [visuals, setVisuals] = useState<RowVisual[]>(() =>
    reduced
      ? INITIAL_VISUALS
      : ROWS.map(() => ({ chars: 0, cursor: false, fired: false, revealed: false })),
  );

  useEffect(() => {
    if (reduced) {
      setVisuals(INITIAL_VISUALS);
      return;
    }
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let w = 1;
    let h = 1;
    let dpr = 1;
    const particles: Particle[] = [];
    const burstFired = [false, false, false];
    let cycleT = 0;

    const layout = () => {
      const r = stage.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    };
    layout();

    const ro = new ResizeObserver(layout);
    ro.observe(stage);
    const stopDpr = watchDevicePixelRatio(layout);

    const spawnBurst = (cx: number, cy: number, rgb: string) => {
      for (let p = 0; p < 34; p++) {
        const forward = p < 22;
        const angle = forward
          ? (Math.random() - 0.5) * 0.95
          : Math.PI + (Math.random() - 0.5) * 1.1;
        const speed = (forward ? 140 : 75) + Math.random() * 210;
        particles.push({
          x: cx + (Math.random() - 0.5) * 4,
          y: cy + (Math.random() - 0.5) * 6,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          r: 0.9 + Math.random() * 1.4,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.45,
          rgb,
        });
      }
    };

    let raf = 0;
    let last = performance.now();
    let lastUiKey = "";

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      if (inView) {
        const prevT = cycleT;
        cycleT = (cycleT + dt) % TOTAL_CYCLE;
        if (cycleT < prevT) {
          burstFired[0] = burstFired[1] = burstFired[2] = false;
          particles.length = 0;
        }
      }

      // Compute React UI state for typing + reveal only when values change
      const nextVisuals: RowVisual[] = ROWS.map((row, i) => {
        const local = cycleT - i * ROW_DUR;
        if (local < 0) {
          return { chars: 0, cursor: false, fired: false, revealed: false };
        }
        if (local < TYPE_DUR) {
          const chars = Math.min(
            row.endpoint.length,
            Math.max(1, Math.floor((local / TYPE_DUR) * row.endpoint.length)),
          );
          return { chars, cursor: true, fired: false, revealed: false };
        }
        return {
          chars: row.endpoint.length,
          cursor: false,
          fired: true,
          revealed: local >= HIT_AT + 0.12,
        };
      });

      const uiKey = nextVisuals
        .map((v) => `${v.chars}:${v.cursor ? 1 : 0}:${v.fired ? 1 : 0}:${v.revealed ? 1 : 0}`)
        .join("|");
      if (uiKey !== lastUiKey) {
        lastUiKey = uiKey;
        setVisuals(nextVisuals);
      }

      // Draw canvas
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      if (w >= 640) {
        const glassX = w * 0.48;
        const glassLeft = glassX - GLASS_W / 2;
        const glassRight = glassX + GLASS_W / 2;
        const rightBulletX = w * 0.545;
        const rowH = h / ROW_COUNT;

        // 1. Tempered-glass barrier pane
        const paneGrad = ctx.createLinearGradient(glassLeft, 0, glassRight, 0);
        paneGrad.addColorStop(0, "rgba(255, 255, 255, 0.08)");
        paneGrad.addColorStop(0.35, "rgba(255, 255, 255, 0.02)");
        paneGrad.addColorStop(0.7, "rgba(255, 255, 255, 0.03)");
        paneGrad.addColorStop(1, "rgba(255, 255, 255, 0.09)");
        ctx.fillStyle = paneGrad;
        ctx.fillRect(glassLeft, 2, GLASS_W, h - 4);

        ctx.strokeStyle = "rgba(245, 244, 239, 0.24)";
        ctx.lineWidth = 1;
        ctx.strokeRect(glassLeft + 0.5, 2.5, GLASS_W - 1, h - 5);

        for (let i = 0; i < ROW_COUNT; i++) {
          const y = rowH * (i + 0.5) + 4;
          const isDrift = ROWS[i].tone === "drift";
          const isPass = ROWS[i].tone === "pass";
          const rgb = isDrift ? "255, 74, 61" : isPass ? "245, 230, 20" : "245, 244, 239";
          const local = cycleT - i * ROW_DUR;

          // Base horizontal track line (left -> glass)
          ctx.strokeStyle = "rgba(245, 244, 239, 0.12)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(glassLeft, y);
          ctx.stroke();

          // Beam racing across to the glass
          if (local >= TYPE_DUR && local < HIT_AT) {
            const u = (local - TYPE_DUR) / BEAM_DUR;
            const px = u * glassLeft;
            const tail = 95;
            const grad = ctx.createLinearGradient(px - tail, y, px, y);
            grad.addColorStop(0, `rgba(${rgb}, 0)`);
            grad.addColorStop(1, `rgba(${rgb}, 0.95)`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(Math.max(0, px - tail), y);
            ctx.lineTo(px, y);
            ctx.stroke();

            ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
            ctx.beginPath();
            ctx.arc(px, y, 2.3, 0, Math.PI * 2);
            ctx.fill();
          }

          // Trigger particle burst once at HIT_AT
          const crackX = glassLeft + GLASS_W * 0.46;
          if (local >= HIT_AT && !burstFired[i]) {
            burstFired[i] = true;
            spawnBurst(crackX, y, rgb);
          }

          // After impact: connector line + etched glass spiderweb dent
          if (local >= HIT_AT) {
            const sinceHit = local - HIT_AT;
            const impact = Math.max(0, 1 - sinceHit / 0.65);

            // Connector line shooting from glass to right bullet
            const connProgress = Math.min(1, sinceHit / 0.16);
            const connEnd = crackX + (rightBulletX - crackX) * connProgress;
            ctx.strokeStyle = `rgba(${rgb}, ${0.55 + impact * 0.45})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(crackX + 2, y);
            ctx.lineTo(connEnd, y);
            ctx.stroke();

            // Impact flash bloom
            if (impact > 0.02) {
              const bloom = ctx.createRadialGradient(crackX, y, 0, crackX, y, 26);
              bloom.addColorStop(0, `rgba(${rgb}, ${0.65 * impact})`);
              bloom.addColorStop(0.45, `rgba(255, 255, 255, ${0.28 * impact})`);
              bloom.addColorStop(1, `rgba(${rgb}, 0)`);
              ctx.fillStyle = bloom;
              ctx.beginPath();
              ctx.arc(crackX, y, 26, 0, Math.PI * 2);
              ctx.fill();
            }

            // Realistic glass spiderweb fracture clipped inside glass pane
            const crack = CRACKS[i];
            const vis = 0.55 + impact * 0.45;
            ctx.save();
            ctx.beginPath();
            ctx.rect(glassLeft + 1, 3, GLASS_W - 2, h - 6);
            ctx.clip();

            for (const s of crack.segs) {
              ctx.strokeStyle = `rgba(245, 244, 239, ${s.a * vis})`;
              ctx.lineWidth = s.w;
              ctx.beginPath();
              ctx.moveTo(crackX + s.x1, y + s.y1);
              ctx.lineTo(crackX + s.x2, y + s.y2);
              ctx.stroke();
            }
            for (const arc of crack.arcs) {
              ctx.strokeStyle = `rgba(255, 255, 255, ${arc.a * vis})`;
              ctx.lineWidth = 0.7;
              ctx.beginPath();
              ctx.arc(crackX, y, arc.r, arc.a0, arc.a1);
              ctx.stroke();
            }
            ctx.fillStyle = `rgba(255, 255, 255, ${0.7 + impact * 0.3})`;
            ctx.beginPath();
            ctx.arc(crackX, y, 1.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.restore();
          }
        }

        // 2. Update & render impact spray particles
        for (let p = particles.length - 1; p >= 0; p--) {
          const pt = particles[p];
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            particles.splice(p, 1);
            continue;
          }
          const drag = Math.exp(-3.2 * dt);
          pt.vx *= drag;
          pt.vy *= drag;
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          const a = 1 - pt.life / pt.maxLife;
          ctx.fillStyle = `rgba(${pt.rgb}, ${a * 0.9})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (inView) raf = requestAnimationFrame(step);
    };

    if (inView) raf = requestAnimationFrame(step);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      stopDpr();
    };
  }, [inView, reduced]);

  return (
    <div>
      {/* Column labels matching Hamming.ai */}
      <div className="hidden grid-cols-12 items-center pb-5 font-mono text-[13px] text-fog lg:grid">
        <div className="col-span-5">Requests</div>
        <div className="col-span-2 -ml-4 text-center text-paper">Meridian proxy</div>
        <div className="col-span-5 pl-6">What Meridian caught</div>
      </div>

      <div ref={stageRef} className="relative">
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
        />

        <div className="relative z-10">
          {ROWS.map((row, idx) => {
            const v = visuals[idx];
            const isDrift = row.tone === "drift";
            const isPass = row.tone === "pass";
            const typedText = row.endpoint.slice(0, v.chars);

            return (
              <div
                key={row.id}
                className="grid grid-cols-1 items-center gap-4 py-7 lg:min-h-[124px] lg:grid-cols-12 lg:gap-0 lg:py-8"
              >
                {/* Left: Typewriter prompt sitting above its track */}
                <div className="lg:col-span-5 lg:pr-10">
                  <p
                    className={`min-h-[24px] truncate pb-3 font-mono text-[14px] transition-colors duration-300 ${
                      v.fired
                        ? isDrift
                          ? "text-drift"
                          : isPass
                            ? "text-signal"
                            : "text-paper/85"
                        : "text-paper"
                    }`}
                  >
                    {typedText}
                    {v.cursor && (
                      <span
                        aria-hidden="true"
                        className="ml-0.5 inline-block h-[14px] w-[7px] translate-y-[2px] bg-paper"
                      />
                    )}
                  </p>
                </div>

                {/* Center spacer for the glass barrier */}
                <div className="hidden lg:col-span-2 lg:block" />

                {/* Right: Finding row revealed right on glass impact */}
                <div
                  className={`border-t border-paper/15 pt-4 transition-all duration-500 ease-out lg:col-span-5 lg:pl-6 ${
                    v.revealed ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`inline-block size-2 rounded-[1px] ${
                          isDrift ? "bg-drift" : isPass ? "bg-signal" : "bg-paper/80"
                        }`}
                      />
                      <span className="font-mono text-[13px] text-fog">{row.time}</span>
                      <span className="text-[15px] font-medium text-paper">{row.provider}</span>
                    </p>
                    <span
                      className={`font-mono text-[13.5px] ${
                        isDrift ? "text-drift" : isPass ? "text-signal" : "text-fog"
                      }`}
                    >
                      {row.status}
                    </span>
                  </div>

                  <p className="mt-2.5 text-[16px] leading-[1.45] text-paper lg:text-[17px]">
                    {row.before}
                    <span
                      className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[14.5px] ${
                        isDrift
                          ? "bg-drift/25 text-drift"
                          : isPass
                            ? "bg-signal/20 text-signal"
                            : "bg-white/[0.08] text-paper"
                      }`}
                    >
                      {row.highlight}
                    </span>
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
