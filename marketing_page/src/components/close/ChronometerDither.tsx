"use client";
import { useEffect, useRef } from "react";
import { type HandAngles, handAngles } from "@/lib/close";
import { ditherToDots, greyscaleInPlace } from "@/lib/dither";
import { watchDevicePixelRatio } from "@/lib/dpr";

/**
 * SPEC §3.10 — a Harrison-style marine chronometer, drawn procedurally to an
 * offscreen canvas in greys, ordered-dithered (Bayer 8×8, 4px cells) and shown
 * as glowing paper dots. The 12 o'clock index is drawn in signal yellow, so the
 * dither flags it and it glows yellow: the meridian. Redrawn once per UTC
 * second; paused off-screen / in hidden tabs; reduced motion holds the frame
 * at load time.
 *
 * The dither pass takes any CanvasImageSource: if `public/footer-hand.png`
 * exists it is composited (greyscale) beneath the chronometer first.
 */

const CELL = 4; // dither grid, CSS px
const MAX_W = 420;
const ASPECT = 1.16; // dial + crown and bow above it
const ASPECT_WITH_HAND = 1.62;
const HAND_SRC = "/footer-hand.png";
/** Set at build time (next.config.ts) when `public/footer-hand.png` exists. */
const HAS_HAND = process.env.FOOTER_HAND === "1";

const PAPER: [number, number, number] = [245, 244, 239];
const SIGNAL: [number, number, number] = [245, 230, 20];
const SIGNAL_HEX = "#F5E614";

function makeSprite([r, g, b]: [number, number, number]): HTMLCanvasElement {
  const s = 32;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const x = c.getContext("2d")!;
  const grd = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grd.addColorStop(0, `rgba(${r},${g},${b},1)`);
  grd.addColorStop(0.24, `rgba(${r},${g},${b},0.95)`);
  grd.addColorStop(0.36, `rgba(${r},${g},${b},0.32)`);
  grd.addColorStop(0.6, `rgba(${r},${g},${b},0.07)`);
  grd.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = grd;
  x.fillRect(0, 0, s, s);
  return c;
}

const grey = (v: number, a = 1) => {
  const c = Math.round(v * 255);
  return `rgba(${c},${c},${c},${a})`;
};

/** Paint the chronometer in greys (luminance = dot density). Dial centre (cx, cy), bezel radius R. */
function drawChronometer(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  a: HandAngles,
) {
  const TAU = Math.PI * 2;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";

  // ── bow (the ring the box gimbal holds) and pendant crown ──
  const bowY = cy - R * 1.27;
  g.strokeStyle = grey(0.62);
  g.lineWidth = R * 0.05;
  g.beginPath();
  g.ellipse(cx, bowY, R * 0.16, R * 0.11, 0, 0, TAU);
  g.stroke();
  // stem
  g.fillStyle = grey(0.5);
  g.fillRect(cx - R * 0.045, cy - R * 1.08, R * 0.09, R * 0.1);
  // knurled crown
  const kw = R * 0.2;
  const kh = R * 0.11;
  const ky = cy - R * 1.19;
  const crown = g.createLinearGradient(cx - kw / 2, 0, cx + kw / 2, 0);
  crown.addColorStop(0, grey(0.35));
  crown.addColorStop(0.35, grey(0.92));
  crown.addColorStop(1, grey(0.3));
  g.fillStyle = crown;
  g.beginPath();
  g.roundRect(cx - kw / 2, ky, kw, kh, R * 0.025);
  g.fill();
  g.strokeStyle = grey(0.06);
  g.lineWidth = R * 0.012;
  for (let i = 1; i < 8; i++) {
    const x = cx - kw / 2 + (kw * i) / 8;
    g.beginPath();
    g.moveTo(x, ky + kh * 0.18);
    g.lineTo(x, ky + kh * 0.82);
    g.stroke();
  }

  // ── bezel: a lit metal ring, bright upper-left, falling into shadow ──
  const bez = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  bez.addColorStop(0, grey(0.95));
  bez.addColorStop(0.45, grey(0.55));
  bez.addColorStop(1, grey(0.16));
  g.fillStyle = bez;
  g.beginPath();
  g.arc(cx, cy, R, 0, TAU);
  g.arc(cx, cy, R * 0.86, 0, TAU, true);
  g.fill("evenodd");
  // inner bevel: the opposite lighting reads as a step down to the dial
  const bevel = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  bevel.addColorStop(0, grey(0.12));
  bevel.addColorStop(1, grey(0.7));
  g.strokeStyle = bevel;
  g.lineWidth = R * 0.03;
  g.beginPath();
  g.arc(cx, cy, R * 0.875, 0, TAU);
  g.stroke();
  // knurled outer edge
  g.strokeStyle = grey(0.03);
  g.lineWidth = R * 0.012;
  for (let i = 0; i < 120; i++) {
    const t = (i / 120) * TAU;
    const c = Math.cos(t);
    const s = Math.sin(t);
    g.beginPath();
    g.moveTo(cx + c * R * 0.955, cy + s * R * 0.955);
    g.lineTo(cx + c * R * 1.005, cy + s * R * 1.005);
    g.stroke();
  }

  // ── dial: dark enamel with a soft light pool ──
  const dial = g.createRadialGradient(cx - R * 0.3, cy - R * 0.35, R * 0.05, cx, cy, R * 0.86);
  dial.addColorStop(0, grey(0.34));
  dial.addColorStop(0.6, grey(0.13));
  dial.addColorStop(1, grey(0.04));
  g.fillStyle = dial;
  g.beginPath();
  g.arc(cx, cy, R * 0.86, 0, TAU);
  g.fill();

  // chapter ring: two hairlines enclosing the minute track
  g.strokeStyle = grey(0.7);
  g.lineWidth = R * 0.012;
  for (const r of [0.81, 0.69]) {
    g.beginPath();
    g.arc(cx, cy, R * r, 0, TAU);
    g.stroke();
  }
  // 60 minute ticks, every fifth long
  for (let i = 0; i < 60; i++) {
    const t = (i / 60) * TAU - Math.PI / 2;
    const long = i % 5 === 0;
    const r0 = long ? 0.69 : 0.74;
    g.strokeStyle = grey(long ? 1 : 0.85);
    g.lineWidth = R * (long ? 0.03 : 0.014);
    g.beginPath();
    g.moveTo(cx + Math.cos(t) * R * r0, cy + Math.sin(t) * R * r0);
    g.lineTo(cx + Math.cos(t) * R * 0.81, cy + Math.sin(t) * R * 0.81);
    g.stroke();
  }
  // hour indices as dots (no numerals); twelve is the meridian, in signal
  for (let i = 0; i < 12; i++) {
    const t = (i / 12) * TAU - Math.PI / 2;
    const r = R * 0.59;
    const x = cx + Math.cos(t) * r;
    const y = cy + Math.sin(t) * r;
    g.beginPath();
    if (i === 0) {
      g.fillStyle = SIGNAL_HEX;
      g.arc(x, y, R * 0.068, 0, TAU);
    } else {
      g.fillStyle = grey(i % 3 === 0 ? 1 : 0.88);
      g.arc(x, y, R * (i % 3 === 0 ? 0.048 : 0.034), 0, TAU);
    }
    g.fill();
  }

  // ── hands ──
  const hand = (angle: number, draw: () => void) => {
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    draw();
    g.restore();
  };
  // hour: tapered blade ending in a hollow pomme
  hand(a.hour, () => {
    g.fillStyle = grey(1);
    g.beginPath();
    g.moveTo(-R * 0.035, R * 0.1);
    g.lineTo(R * 0.035, R * 0.1);
    g.lineTo(R * 0.016, -R * 0.33);
    g.lineTo(-R * 0.016, -R * 0.33);
    g.closePath();
    g.fill();
    g.strokeStyle = grey(1);
    g.lineWidth = R * 0.028;
    g.beginPath();
    g.arc(0, -R * 0.38, R * 0.05, 0, TAU);
    g.stroke();
    g.lineWidth = R * 0.02;
    g.beginPath();
    g.moveTo(0, -R * 0.43);
    g.lineTo(0, -R * 0.47);
    g.stroke();
  });
  // minute: long tapered blade
  hand(a.minute, () => {
    g.fillStyle = grey(1);
    g.beginPath();
    g.moveTo(-R * 0.028, R * 0.12);
    g.lineTo(R * 0.028, R * 0.12);
    g.lineTo(R * 0.007, -R * 0.74);
    g.lineTo(-R * 0.007, -R * 0.74);
    g.closePath();
    g.fill();
  });
  // seconds: fine needle with a counterweight
  hand(a.second, () => {
    g.strokeStyle = grey(0.95);
    g.lineWidth = R * 0.013;
    g.beginPath();
    g.moveTo(0, R * 0.2);
    g.lineTo(0, -R * 0.8);
    g.stroke();
    g.fillStyle = grey(0.95);
    g.beginPath();
    g.arc(0, R * 0.17, R * 0.035, 0, TAU);
    g.fill();
  });
  // arbor
  g.fillStyle = grey(1);
  g.beginPath();
  g.arc(cx, cy, R * 0.045, 0, TAU);
  g.fill();
  g.fillStyle = grey(0.2);
  g.beginPath();
  g.arc(cx, cy, R * 0.014, 0, TAU);
  g.fill();

  // ── glass: a faint specular crescent, upper left ──
  const spec = g.createRadialGradient(cx - R * 0.42, cy - R * 0.48, 0, cx - R * 0.42, cy - R * 0.48, R * 0.55);
  spec.addColorStop(0, "rgba(255,255,255,0.16)");
  spec.addColorStop(1, "rgba(255,255,255,0)");
  g.globalCompositeOperation = "lighter";
  g.fillStyle = spec;
  g.beginPath();
  g.arc(cx, cy, R * 0.86, 0, TAU);
  g.fill();

  g.restore();
}

export default function ChronometerDither({ reducedMotion }: { reducedMotion: boolean }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const paperSprite = makeSprite(PAPER);
    const signalSprite = makeSprite(SIGNAL);
    // Chronometer face (greys) and the composited image the dither reads.
    const face = document.createElement("canvas");
    const fctx = face.getContext("2d")!;
    const work = document.createElement("canvas");
    const wctx = work.getContext("2d", { willReadFrequently: true })!;
    const canFilter = "filter" in ctx;

    let handImg: CanvasImageSource | null = null;
    let w = 0;
    let h = 0;
    let dpr = 0;
    let lastSecond = -1;
    let timer = 0;
    let inView = false;
    let alive = true;
    const frozen = new Date(); // reduced motion: hands held at load time

    /** Size everything to the wrapper; returns false when nothing changed. */
    const layout = () => {
      const nw = Math.max(160, Math.min(MAX_W, Math.floor(wrap.clientWidth / CELL) * CELL));
      const nh = Math.round((nw * (handImg ? ASPECT_WITH_HAND : ASPECT)) / CELL) * CELL;
      const nd = Math.min(2, window.devicePixelRatio || 1);
      if (nw === w && nh === h && nd === dpr) return false;
      w = nw;
      h = nh;
      dpr = nd;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      face.width = work.width = w;
      face.height = work.height = h;
      lastSecond = -1;
      return true;
    };

    const render = (date: Date) => {
      const sec = Math.floor(date.getTime() / 1000);
      if (sec === lastSecond) return;
      lastSecond = sec;

      const R = w * 0.47;
      const cx = w / 2;
      const cy = R * 1.42; // leaves room for the crown and bow
      fctx.clearRect(0, 0, w, h);
      drawChronometer(fctx, cx, cy, R, handAngles(date));

      // Compose: optional hand photo (greyscale, beneath), then the chronometer.
      wctx.clearRect(0, 0, w, h);
      if (handImg) {
        const iw = (handImg as HTMLImageElement).naturalWidth || w;
        const ih = (handImg as HTMLImageElement).naturalHeight || w;
        const top = cy + R * 0.35;
        const boxH = h - top;
        const s = Math.min(w / iw, boxH / ih) * 1.0;
        wctx.save();
        if (canFilter) wctx.filter = "grayscale(1)";
        wctx.drawImage(handImg, (w - iw * s) / 2, top + (boxH - ih * s), iw * s, ih * s);
        wctx.restore();
        if (!canFilter) {
          // No canvas filters (Safari < 18): desaturate by hand, so skin tones never read as signal.
          const img = wctx.getImageData(0, 0, w, h);
          greyscaleInPlace(img.data);
          wctx.putImageData(img, 0, 0);
        }
      }
      wctx.drawImage(face, 0, 0);

      const dots = ditherToDots(wctx.getImageData(0, 0, w, h), CELL);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      const size = CELL * 1.9; // bright core ≈ 2px, halo spills into the gap
      const half = size / 2;
      for (let i = 0; i < dots.count; i++) {
        const sig = dots.signal[i] === 1;
        ctx.globalAlpha = sig ? 1 : 0.42 + 0.58 * dots.lum[i];
        ctx.drawImage(sig ? signalSprite : paperSprite, dots.x[i] - half, dots.y[i] - half, size, size);
      }
      // Bloom: a blurred copy of the field over itself, so dense areas glow
      // (skipped where canvas filters are unsupported: the dots still glow).
      if (!canFilter) return;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.filter = `blur(${7 * dpr}px)`;
      ctx.globalAlpha = 0.45;
      ctx.drawImage(canvas, 0, 0);
      ctx.filter = "none";
    };

    const running = () => alive && !reducedMotion && inView && !document.hidden;
    const tick = () => {
      timer = 0;
      render(new Date());
      schedule();
    };
    const schedule = () => {
      if (timer || !running()) return;
      // Land just after the next whole UTC second.
      timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 8);
    };
    const sync = () => {
      if (running()) {
        render(new Date());
        schedule();
      } else if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
    };
    const redraw = () => render(reducedMotion ? frozen : new Date());

    layout();
    redraw();

    const ro = new ResizeObserver(() => {
      if (layout()) redraw();
    });
    ro.observe(wrap);
    // A move to a display with another pixel ratio resizes nothing; layout() sees the new ratio.
    const stopDpr = watchDevicePixelRatio(() => {
      if (layout()) redraw();
    });
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      sync();
    });
    io.observe(canvas);
    const onVis = () => sync();
    document.addEventListener("visibilitychange", onVis);

    // Optional hand photo, only requested when the build found it.
    if (HAS_HAND) {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        if (!alive) return;
        handImg = img;
        if (layout()) redraw();
      };
      img.src = HAND_SRC;
    }

    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      ro.disconnect();
      stopDpr();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reducedMotion]);

  return (
    <div ref={wrapRef} className="flex w-full max-w-[420px] justify-center">
      <canvas ref={canvasRef} aria-hidden="true" className="block" />
      <span className="sr-only">
        A marine chronometer drawn in dots, keeping Greenwich time.
      </span>
    </div>
  );
}
