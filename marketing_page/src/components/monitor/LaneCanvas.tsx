"use client";
import { useEffect, useRef } from "react";
import {
  KIND_HEIGHT,
  SLOTS,
  SLOTS_PER_SECOND,
  SPEED,
  STATIC_TIME,
  TICK_PITCH,
  TICK_WIDTH,
  buildSchedule,
} from "@/lib/monitor";
import { watchDevicePixelRatio } from "@/lib/dpr";

/** Vertical padding above the first and below the last lane, px (matches the label rows). */
export const LANE_PAD_Y = 18;
/** Desktop gutter for the lane labels, px. */
export const LABEL_GUTTER = 136;
/** Scanner position as a fraction of canvas width (SPEC §3.5). */
const SCANNER_AT = 0.62;

const GREY = "#4A4944";
const PAPER = "#F5F4EF";
const DRIFT = "#FF4A3D";
const NIGHT: [number, number, number] = [5, 5, 5];
const SIGNAL_RGB: [number, number, number] = [245, 230, 20];
const DRIFT_RGB: [number, number, number] = [255, 74, 61];
const PAPER_RGB: [number, number, number] = [245, 244, 239];

const rgba = ([r, g, b]: [number, number, number], a: number) => `rgba(${r},${g},${b},${a})`;

function makeSprite(rgb: [number, number, number]): HTMLCanvasElement {
  const s = 64;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, rgba(rgb, 0.9));
  g.addColorStop(0.18, rgba(rgb, 0.45));
  g.addColorStop(0.45, rgba(rgb, 0.12));
  g.addColorStop(0.75, rgba(rgb, 0.03));
  g.addColorStop(1, rgba(rgb, 0));
  x.fillStyle = g;
  x.fillRect(0, 0, s, s);
  return c;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;

/**
 * Six agent lanes streaming tool-call ticks through the yellow scanner
 * (SPEC §3.5). The canvas owns the monitor's single clock and reports it on
 * every frame through `onClock`, so the findings log stays in step with it.
 */
export default function LaneCanvas({
  paused,
  reducedMotion,
  onClock,
  onRunning,
}: {
  paused: boolean;
  reducedMotion: boolean;
  onClock: (t: number) => void;
  /** Called when the clock starts or stops (off-screen, hidden tab, paused). */
  onRunning?: (running: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pausedRef = useRef(paused);
  const onClockRef = useRef(onClock);
  const onRunningRef = useRef(onRunning);
  const controls = useRef<{ sync: () => void } | null>(null);

  useEffect(() => {
    onClockRef.current = onClock;
    onRunningRef.current = onRunning;
  }, [onClock, onRunning]);

  useEffect(() => {
    pausedRef.current = paused;
    controls.current?.sync();
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const schedule = buildSchedule();
    const signalSprite = makeSprite(SIGNAL_RGB);
    const driftSprite = makeSprite(DRIFT_RGB);
    const paperSprite = makeSprite(PAPER_RGB);
    const wide = window.matchMedia("(min-width: 768px)");

    // ───── layout ─────
    let w = 1;
    let h = 1;
    let dpr = 1;
    let lanes = 6;
    let gutter = 0;
    let sx = 0;
    const laneY = new Float32Array(6);
    const pulse = new Float32Array(6);
    let scanGrad: CanvasGradient | null = null;
    let haloGrad: CanvasGradient | null = null;
    let fadeR: CanvasGradient | null = null;
    let fadeL: CanvasGradient | null = null;

    const layout = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width);
      h = Math.max(1, rect.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      lanes = wide.matches ? 6 : 4;
      gutter = wide.matches ? LABEL_GUTTER : 0;
      sx = Math.round(w * SCANNER_AT) + 0.5;
      const pitch = (h - 2 * LANE_PAD_Y) / lanes;
      for (let i = 0; i < lanes; i++) laneY[i] = Math.round(LANE_PAD_Y + pitch * (i + 0.5));

      scanGrad = ctx.createLinearGradient(0, 0, 0, h);
      scanGrad.addColorStop(0, rgba(SIGNAL_RGB, 0));
      scanGrad.addColorStop(0.08, rgba(SIGNAL_RGB, 0.95));
      scanGrad.addColorStop(0.92, rgba(SIGNAL_RGB, 0.95));
      scanGrad.addColorStop(1, rgba(SIGNAL_RGB, 0));
      haloGrad = ctx.createLinearGradient(0, 0, 0, h);
      haloGrad.addColorStop(0, rgba(SIGNAL_RGB, 0));
      haloGrad.addColorStop(0.12, rgba(SIGNAL_RGB, 0.1));
      haloGrad.addColorStop(0.88, rgba(SIGNAL_RGB, 0.1));
      haloGrad.addColorStop(1, rgba(SIGNAL_RGB, 0));
      // Right ~10% fades out; the left edge fades in from the label gutter.
      fadeR = ctx.createLinearGradient(w * 0.9, 0, w, 0);
      fadeR.addColorStop(0, rgba(NIGHT, 0));
      fadeR.addColorStop(1, rgba(NIGHT, 1));
      const fl = gutter + (wide.matches ? 56 : 40);
      fadeL = ctx.createLinearGradient(gutter, 0, fl, 0);
      fadeL.addColorStop(0, rgba(NIGHT, 1));
      fadeL.addColorStop(1, rgba(NIGHT, 0));
    };

    // ───── state ─────
    let t = reducedMotion ? STATIC_TIME : 0;
    let last = 0;
    let raf = 0;
    let inView = false;

    const draw = (dt: number) => {
      t += dt;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);

      const base = SPEED * t; // x of slot m is sx + base - TICK_PITCH * m
      const mMin = Math.ceil((sx + base - w - TICK_PITCH) / TICK_PITCH);
      const mMax = Math.floor((sx + base - gutter + TICK_PITCH) / TICK_PITCH);
      const nowSlot = Math.round(t * SLOTS_PER_SECOND);
      const k = dt > 0 ? 1 - Math.exp(-dt * 14) : 1;

      for (let l = 0; l < lanes; l++) {
        const K = schedule.kind[l];
        const R = schedule.red[l];
        const y = laneY[l];
        let style = "";

        for (let m = mMin; m <= mMax; m++) {
          const j = mod(m, SLOTS);
          const x = sx + base - TICK_PITCH * m;
          const v = K[j];
          const measured = x >= sx;
          if (v === 0) {
            // Idle: dotted baseline.
            const c = measured ? PAPER : GREY;
            if (c !== style) {
              ctx.fillStyle = style = c;
            }
            ctx.globalAlpha = measured ? 0.42 : 0.7;
            ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
            continue;
          }
          const c = measured ? (R[j] ? DRIFT : PAPER) : GREY;
          if (c !== style) {
            ctx.fillStyle = style = c;
          }
          ctx.globalAlpha = measured && !R[j] ? 0.9 : 1;
          const th = KIND_HEIGHT[v];
          ctx.fillRect(x - TICK_WIDTH / 2, y - th / 2, TICK_WIDTH, th);
        }

        // Crossing activity → a short pulse on the scanner, brightest at a
        // session's leading edge.
        const cur = mod(nowSlot, SLOTS);
        let target = 0;
        if (K[cur] !== 0) {
          let back = 0;
          while (back < 10 && K[mod(nowSlot - back - 1, SLOTS)] !== 0) back++;
          target = 0.4 + 0.6 * (1 - back / 10);
        }
        pulse[l] += (target - pulse[l]) * k;
      }

      // Bloom on ticks just past the line (white or red).
      ctx.globalCompositeOperation = "lighter";
      for (let l = 0; l < lanes; l++) {
        const K = schedule.kind[l];
        const R = schedule.red[l];
        const y = laneY[l];
        const mStart = Math.floor((base) / TICK_PITCH);
        for (let m = mStart; m > mStart - 5; m--) {
          const j = mod(m, SLOTS);
          if (K[j] === 0) continue;
          const x = sx + base - TICK_PITCH * m;
          const d = x - sx;
          if (d < 0 || d > 26) continue;
          const a = (1 - d / 26) * (R[j] ? 0.55 : 0.22);
          const s = R[j] ? 30 : 22;
          ctx.globalAlpha = a;
          ctx.drawImage(R[j] ? driftSprite : paperSprite, x - s / 2, y - s / 2, s, s);
        }
      }

      // Edge fades (over the stream, under the scanner).
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      if (fadeR) {
        ctx.fillStyle = fadeR;
        ctx.fillRect(w * 0.9, 0, w * 0.1 + 1, h);
      }
      if (fadeL) {
        ctx.fillStyle = fadeL;
        ctx.fillRect(gutter, 0, 60, h);
      }
      if (gutter > 0) ctx.clearRect(0, 0, gutter, h);

      // ───── the scanner (the meridian) ─────
      if (haloGrad && scanGrad) {
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = haloGrad;
        ctx.lineCap = "butt";
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.lineWidth = 9;
        ctx.globalAlpha = 1;
        ctx.stroke();
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = 0.6;
        ctx.stroke();
        for (let l = 0; l < lanes; l++) {
          const p = pulse[l];
          if (p < 0.02) continue;
          ctx.globalAlpha = p * 0.85;
          ctx.drawImage(signalSprite, sx - 17, laneY[l] - 28, 34, 56);
        }
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
        ctx.strokeStyle = scanGrad;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      onClockRef.current(t);
    };

    const running = () => !reducedMotion && inView && !pausedRef.current && !document.hidden;
    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
      last = now;
      draw(dt);
      if (running()) raf = requestAnimationFrame(frame);
    };
    let reported: boolean | null = null;
    const sync = () => {
      const on = running();
      if (on !== reported) {
        reported = on;
        onRunningRef.current?.(on);
      }
      if (on) {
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
    const onWide = () => {
      layout();
      if (!raf) draw(0);
    };
    wide.addEventListener("change", onWide);

    return () => {
      controls.current = null;
      if (raf) cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      wide.removeEventListener("change", onWide);
      stopDpr();
    };
  }, [reducedMotion]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 h-full w-full" />;
}
