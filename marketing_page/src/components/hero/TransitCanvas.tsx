"use client";
import { type RefObject, useEffect, useRef } from "react";
import {
  AXIAL_TILT_RAD,
  gaussianNoiseHome,
  mulberry32,
  sampleGraticule,
} from "@/lib/graticule";
import {
  ARC_DRAW_END,
  ARC_DRAW_START,
  CONDENSE_END,
  DRIFT_END,
  DRIFT_START,
  MAX_DRIFT_DEG,
  NOISE_FADE_END,
  driftShape,
  isDriftRed,
  loadProgress,
  transitBoost,
} from "@/lib/particles";
import { watchDevicePixelRatio } from "@/lib/dpr";
import { easeOut, progressInRange, smoothstep } from "@/lib/scroll";

/** Anchors handed to the chips each frame: [x0,y0,x1,y1,x2,y2, visible(0|1)]. */
export type ChipAnchors = Float32Array;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const SPIN_RATE = TAU / 120; // one revolution per 120 s
const PERSPECTIVE = 4.2; // camera distance in radii
const NOISE_SIGMA = 0.42;
/** Scroll carries the drifted meridian across the arc so the beat scrubs. */
const SCROLL_SPIN = 64 * DEG;
const PICK_AT = 0.22; // choose the meridian slightly before the drift begins
const RELEASE_BELOW = 0.18;
const PICK_REL_LON = -32; // degrees left of the observer's meridian at drift onset
const ANCHOR_LATS = [40, 14, -12];

const PAPER: [number, number, number] = [245, 244, 239];
const DRIFT: [number, number, number] = [255, 74, 61];
const SIGNAL: [number, number, number] = [245, 230, 20];

function makeSprite([r, g, b]: [number, number, number], core: number): HTMLCanvasElement {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const grd = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(core, `rgba(${r},${g},${b},0.95)`);
  grd.addColorStop(core * 1.9, `rgba(${r},${g},${b},0.3)`);
  grd.addColorStop(0.5, `rgba(${r},${g},${b},0.1)`);
  grd.addColorStop(0.75, `rgba(${r},${g},${b},0.025)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, s, s);
  return c;
}

const rgba = ([r, g, b]: [number, number, number], a: number) => `rgba(${r},${g},${b},${a})`;

export default function TransitCanvas({
  progressRef,
  subscribe,
  paused,
  reducedMotion,
  onFrame,
}: {
  progressRef: RefObject<number>;
  subscribe: (cb: (p: number) => void) => () => void;
  paused: boolean;
  reducedMotion: boolean;
  onFrame?: (anchors: ChipAnchors, p: number) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const onFrameRef = useRef(onFrame);
  const controls = useRef<{ sync: () => void } | null>(null);

  useEffect(() => {
    onFrameRef.current = onFrame;
  }, [onFrame]);

  useEffect(() => {
    pausedRef.current = paused;
    controls.current?.sync();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    // ───── dots ─────
    const small =
      window.innerWidth < 768 || (navigator.hardwareConcurrency ?? 8) <= 4;
    const N = small ? 2600 : 7000;
    const rng = mulberry32(0x6d3e1d1a);
    const pts = sampleGraticule(N, { rng });
    const lon = new Float32Array(N);
    const lat = new Float32Array(N);
    const cosLat = new Float32Array(N);
    const sinLat = new Float32Array(N);
    const meridian = new Uint8Array(N);
    const line = new Uint8Array(N);
    const nx = new Float32Array(N);
    const ny = new Float32Array(N);
    const nz = new Float32Array(N);
    const phase = new Float32Array(N);
    const noise = new Float32Array(N);
    const jitter = new Float32Array(N);
    const baseA = new Float32Array(N);
    const baseS = new Float32Array(N);
    const red = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      lon[i] = p.lon * DEG;
      lat[i] = p.lat;
      cosLat[i] = Math.cos(p.lat * DEG);
      sinLat[i] = Math.sin(p.lat * DEG);
      meridian[i] = p.kind === "meridian" ? 1 : 0;
      line[i] = p.lineIndex;
      const h = gaussianNoiseHome(rng, NOISE_SIGMA);
      nx[i] = h.x;
      ny[i] = h.y;
      nz[i] = h.z;
      phase[i] = rng() * TAU;
      noise[i] = rng();
      jitter[i] = rng();
      // Parallels sit a touch quieter than meridians: meridians are the subject.
      baseA[i] = (meridian[i] ? 0.62 : 0.5) + rng() * 0.38;
      baseS[i] = 0.82 + rng() * 0.36;
    }
    const probe: { kind: "meridian" | "parallel"; lineIndex: number } = {
      kind: "meridian",
      lineIndex: 0,
    };

    const paperSprite = makeSprite(PAPER, 0.09);
    const driftSprite = makeSprite(DRIFT, 0.11);
    const signalSprite = makeSprite(SIGNAL, 0.12);

    // ───── layout ─────
    let w = 0;
    let h = 0;
    let dpr = 1;
    let cx = 0;
    let cy = 0;
    let R = 0;
    let dot = 8; // sprite size, CSS px
    let arcTop = 0;
    let arcBottom = 0;
    let arcGrad: CanvasGradient | null = null;
    let arcGlowGrad: CanvasGradient | null = null;
    let atmos: CanvasGradient | null = null;

    const layout = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const nav = 64;
      if (w >= 1024) {
        R = Math.min((h - nav) * 0.4, w * 0.27);
        cx = Math.min(w * 0.63, w - R - 56);
        cy = nav + (h - nav) * 0.5;
      } else if (w >= 768) {
        R = Math.min((h - nav) * 0.34, w * 0.34);
        cx = w * 0.56;
        cy = nav + (h - nav) * 0.42;
      } else {
        R = Math.min(w * 0.4, (h - nav) * 0.25);
        cx = w * 0.5;
        cy = nav + R + Math.max(24, (h - nav) * 0.06);
      }
      dot = Math.max(6, Math.min(11.5, R * 0.03));
      arcTop = cy - R * 1.2;
      arcBottom = cy + R * 1.2;
      arcGrad = ctx.createLinearGradient(0, arcTop, 0, arcBottom);
      arcGrad.addColorStop(0, rgba(SIGNAL, 0));
      arcGrad.addColorStop(0.12, rgba(SIGNAL, 0.95));
      arcGrad.addColorStop(0.88, rgba(SIGNAL, 0.95));
      arcGrad.addColorStop(1, rgba(SIGNAL, 0));
      arcGlowGrad = ctx.createLinearGradient(0, arcTop, 0, arcBottom);
      arcGlowGrad.addColorStop(0, rgba(SIGNAL, 0));
      arcGlowGrad.addColorStop(0.2, rgba(SIGNAL, 0.11));
      arcGlowGrad.addColorStop(0.8, rgba(SIGNAL, 0.11));
      arcGlowGrad.addColorStop(1, rgba(SIGNAL, 0));
      atmos = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.5);
      atmos.addColorStop(0, "rgba(245,244,239,0.045)");
      atmos.addColorStop(0.62, "rgba(245,244,239,0.02)");
      atmos.addColorStop(1, "rgba(245,244,239,0)");
    };

    // ───── state ─────
    let simT = reducedMotion ? 10 : 0;
    // Static frame: half a meridian spacing so the arc sits between lines.
    let spinT = reducedMotion ? 7.5 * DEG : 0;
    let driftLine = -1;
    let last = 0;
    let raf = 0;
    let inView = true;
    const anchors: ChipAnchors = new Float32Array(7);

    const pickDriftLine = (spinDeg: number, scrollSpinDeg: number) => {
      let best = 0;
      let bestD = Infinity;
      for (let L = 0; L < 24; L++) {
        let rel = (L * 15 + spinDeg - (PICK_REL_LON + scrollSpinDeg)) % 360;
        if (rel > 180) rel -= 360;
        if (rel < -180) rel += 360;
        if (Math.abs(rel) < bestD) {
          bestD = Math.abs(rel);
          best = L;
        }
      }
      return best;
    };

    const draw = (dt: number) => {
      simT += dt;
      const t = simT;
      // Reduced motion: the held end state of the scroll beat.
      const p = reducedMotion ? 0.75 : (progressRef.current ?? 0);

      const calm = 1 - 0.85 * smoothstep(0.2, 0.45, p);
      spinT += dt * SPIN_RATE * calm;
      const scrollSpin = reducedMotion ? 0 : SCROLL_SPIN * smoothstep(DRIFT_START, 0.6, p);
      const spin = spinT + scrollSpin;

      if (reducedMotion) {
        if (driftLine < 0) driftLine = pickDriftLine(spin / DEG, -PICK_REL_LON + 20);
      } else if (p >= PICK_AT && driftLine < 0) {
        driftLine = pickDriftLine(spin / DEG, scrollSpin / DEG);
      } else if (p < RELEASE_BELOW && driftLine >= 0) {
        driftLine = -1;
        red.fill(0);
      }
      const sDrift = smoothstep(DRIFT_START, DRIFT_END, p);

      const cloud = progressInRange(t, 0, NOISE_FADE_END);
      const condensing = t < CONDENSE_END;
      const arcRaw = progressInRange(t, ARC_DRAW_START, ARC_DRAW_END);
      // easeOut(0) is a hair above 0 (bisection), so gate on the raw value.
      const arcT = arcRaw <= 0 ? 0 : arcRaw >= 1 ? 1 : easeOut(arcRaw);
      const arcX = cx;
      const boostW = Math.max(10, R * 0.05);

      // Same maths as graticule.rotate (tilt toward the viewer, no lean), inlined.
      const ct = Math.cos(AXIAL_TILT_RAD);
      const st = Math.sin(AXIAL_TILT_RAD);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      if (atmos) {
        ctx.globalAlpha = cloud;
        ctx.fillStyle = atmos;
        ctx.fillRect(cx - R * 1.6, cy - R * 1.6, R * 3.2, R * 3.2);
      }

      ctx.globalCompositeOperation = "lighter";
      for (let i = 0; i < N; i++) {
        const k = condensing ? loadProgress(lat[i], t, jitter[i]) : 1;
        const drifted = meridian[i] === 1 && line[i] === driftLine;
        const lam =
          lon[i] + spin + (drifted ? -MAX_DRIFT_DEG * DEG * sDrift * driftShape(cosLat[i], noise[i]) : 0);
        const cl = cosLat[i];
        const x0 = cl * Math.sin(lam);
        const z0 = cl * Math.cos(lam);
        const y0 = sinLat[i];
        let X = x0;
        let Y = y0 * ct - z0 * st;
        let Z = y0 * st + z0 * ct;
        let tw = 1;
        if (k < 1) {
          // Noise home, jittering ("every run says something different").
          const u = 1 - k;
          const jt = 0.014 * u;
          const ph = phase[i];
          const hx = nx[i] + Math.sin(t * 1.9 + ph) * jt;
          const hy = ny[i] + Math.cos(t * 1.6 + ph * 1.3) * jt;
          const hz = nz[i];
          X = hx + (X - hx) * k;
          Y = hy + (Y - hy) * k;
          Z = hz + (Z - hz) * k;
          tw = 1 - u * 0.45 * (0.5 + 0.5 * Math.sin(t * 2.6 + ph * 3));
        }
        const s = PERSPECTIVE / (PERSPECTIVE - Z);
        const sx = cx + X * R * s;
        const sy = cy - Y * R * s;
        let depth = (Z + 1) * 0.5;
        depth = depth < 0 ? 0 : depth > 1 ? 1 : depth;

        let boost = 0;
        if (Z > 0 && arcT > 0 && k === 1) {
          boost = transitBoost(sx, arcX, boostW) * arcT * Z;
        }
        if (drifted && sDrift > 0.02 && Z > 0.05 && sx >= arcX) red[i] = 1;
        probe.kind = meridian[i] === 1 ? "meridian" : "parallel";
        probe.lineIndex = line[i];
        const isRed = isDriftRed(probe, red[i] === 1, driftLine);

        const d15 = depth * Math.sqrt(depth);
        let a = cloud * tw * baseA[i] * (0.18 + 0.82 * d15) * (1 + 0.9 * boost);
        if (isRed) a = Math.max(a, 0.35 + 0.65 * depth);
        if (a > 1) a = 1;
        if (a < 0.01) continue;
        const size = dot * baseS[i] * (0.55 + 0.45 * depth) * (1 + 0.6 * boost) * (isRed ? 1.15 : 1);
        ctx.globalAlpha = a;
        ctx.drawImage(isRed ? driftSprite : paperSprite, sx - size * 0.5, sy - size * 0.5, size, size);
      }

      // ───── the fixed transit arc (observer's meridian) ─────
      if (arcT > 0 && arcGrad && arcGlowGrad) {
        const yEnd = arcTop + (arcBottom - arcTop) * arcT;
        ctx.globalAlpha = 1;
        ctx.lineCap = "butt";
        ctx.strokeStyle = arcGlowGrad;
        ctx.lineWidth = Math.max(7, R * 0.04);
        ctx.beginPath();
        ctx.moveTo(arcX, arcTop);
        ctx.lineTo(arcX, yEnd);
        ctx.stroke();
        ctx.lineWidth = Math.max(3, R * 0.014);
        ctx.globalAlpha = 0.55;
        ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.strokeStyle = arcGrad;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        if (arcT < 1) {
          // A bright bead leads the line as it is drawn.
          ctx.globalCompositeOperation = "lighter";
          const b = dot * 3.2;
          ctx.globalAlpha = 0.9 * (1 - arcT * arcT);
          ctx.drawImage(signalSprite, arcX - b / 2, yEnd - b / 2, b, b);
        }
      }

      // ───── chip anchors on the drifted meridian ─────
      if (driftLine >= 0) {
        const lag = -MAX_DRIFT_DEG * DEG * sDrift * 0.6;
        for (let j = 0; j < 3; j++) {
          const la = ANCHOR_LATS[j] * DEG;
          const lam = driftLine * 15 * DEG + spin + lag;
          const cl = Math.cos(la);
          const x0 = cl * Math.sin(lam);
          const z0 = cl * Math.cos(lam);
          const y0 = Math.sin(la);
          const Y = y0 * ct - z0 * st;
          const Z = y0 * st + z0 * ct;
          const s = PERSPECTIVE / (PERSPECTIVE - Z);
          anchors[j * 2] = cx + x0 * R * s;
          anchors[j * 2 + 1] = cy - Y * R * s;
        }
        anchors[6] = 1;
      } else {
        anchors[6] = 0;
      }
      onFrameRef.current?.(anchors, p);
    };

    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      draw(dt);
      if (running()) raf = requestAnimationFrame(frame);
    };
    const running = () => !reducedMotion && inView && !pausedRef.current && !document.hidden;
    const sync = () => {
      if (running()) {
        if (!raf) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      } else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };
    controls.current = { sync };

    layout();
    draw(0);
    sync();

    const ro = new ResizeObserver(() => {
      layout();
      if (!raf) draw(0);
    });
    ro.observe(canvas);
    // Moving to a display with another pixel ratio resizes nothing, so the RO misses it.
    const stopDpr = watchDevicePixelRatio(() => {
      layout();
      if (!raf) draw(0);
    });
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      sync();
    });
    io.observe(canvas);
    const onVis = () => sync();
    document.addEventListener("visibilitychange", onVis);
    // While paused (or reduced), scrolling still redraws one frame so the
    // drift beat stays scrubbable; reduced motion holds a static end state.
    const unsub = subscribe(() => {
      if (!raf && !reducedMotion) draw(0);
    });

    return () => {
      controls.current = null;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      unsub();
      stopDpr();
    };
  }, [reducedMotion, progressRef, subscribe]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}
