"use client";
import { type RefObject, useEffect, useRef } from "react";
import { AXIAL_TILT_RAD, mulberry32 } from "@/lib/graticule";
import { watchDevicePixelRatio } from "@/lib/dpr";

export type ChipAnchors = Float32Array;

const PARTICLE_COUNT = 64000;
const FORM_DURATION = 5.2; // slow, continuous pouring & coalescence

const VERT_SRC = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aTarget;
layout(location = 1) in vec4 aSeed; // x: side (-1/+1), y: rand01, z: mareNoise, w: craterDetail

uniform float uTime;
uniform float uForm;
uniform float uScroll;
uniform float uAspect;
uniform vec2 uCenter;
uniform float uRadius;
uniform vec2 uMouse;
uniform vec2 uMouseVel;
uniform float uHover;
uniform float uPixelRatio;

out float vAlpha;
out float vShade;
out float vGlow;

mat3 rotY(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
}

mat3 rotX(float a) {
  float c = cos(a), s = sin(a);
  return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
}

mat3 rotZ(float a) {
  float c = cos(a), s = sin(a);
  return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
}

float easeInOutCubic(float t) {
  return t < 0.5 ? 4.0 * t * t * t : 1.0 - pow(-2.0 * t + 2.0, 3.0) / 2.0;
}

void main() {
  float side = aSeed.x;
  float rnd = aSeed.y;
  float mare = aSeed.z;
  float detail = aSeed.w;

  // Continuous staggered stream: leading particles pour in immediately,
  // trailing particles keep streaming from beyond both edges of the screen
  float stagger = clamp((uForm * 1.45) - rnd * 0.45, 0.0, 1.0);
  float form = easeInOutCubic(stagger);

  // Calm, monumental 3D spin
  float spin = uTime * 0.075 + uScroll * 0.85;
  vec3 spherePos = rotZ(${AXIAL_TILT_RAD.toFixed(4)}) * rotY(spin) * aTarget;

  // Organic continuous stream emerging from BEYOND left & right screen edges
  // (no quantized boxes — smooth sinusoidal/fluid vertical spread across full screen height)
  float streamPhase = rnd * 18.0 + detail * 6.28318;
  float edgeY = (detail * 2.0 - 1.0) * 1.45 + sin(streamPhase) * 0.25;
  float edgeZ = cos(streamPhase * 0.7) * 0.45;
  float edgeX = side * (2.6 + rnd * 1.8);
  vec3 entryPos = vec3(edgeX, edgeY, edgeZ);

  // Inverted-cone funnel into a gentle 3D swirl (never rotating behind camera)
  vec3 funneled = mix(entryPos, spherePos, form);
  float swirlEnv = sin(form * 3.14159265);
  float swirlAngle = swirlEnv * (1.55 + rnd * 0.75) * (-side);

  // Swirl around the center in XY/XZ smoothly, then lock onto exact spherePos
  vec3 swirled = rotY(swirlAngle) * rotX(swirlEnv * 0.28 * side) * funneled;
  vec3 pos = mix(swirled, spherePos, smoothstep(0.75, 1.0, form));

  // Perspective projection into NDC
  float camDist = 4.2;
  float zDepth = camDist - pos.z;
  float persp = camDist / max(1.4, zDepth);

  vec2 ndc;
  ndc.x = uCenter.x + (pos.x * persp * uRadius) / uAspect;
  ndc.y = uCenter.y + (pos.y * persp * uRadius);

  // Stiff spherical boundary: liquid hover stays strictly inside the surface
  float hoverRipple = 0.0;
  if (uHover > 0.001) {
    vec2 toPt = ndc - uMouse;
    toPt.x *= uAspect;
    float d2 = dot(toPt, toPt);
    float influence = exp(-d2 * 9.0) * uHover;
    float dist = sqrt(d2 + 0.0001);
    hoverRipple = influence;

    float rimLock = smoothstep(0.15, 0.7, max(0.0, pos.z));
    vec2 perp = vec2(-toPt.y / dist, toPt.x / dist);
    vec2 tangentDisp = perp * (0.022 * influence * rimLock) + uMouseVel * (0.14 * influence * rimLock);
    ndc.x += tangentDisp.x / uAspect;
    ndc.y += tangentDisp.y;
  }

  gl_Position = vec4(ndc, 0.0, 1.0);

  // Crescent directional lighting (top-left lit, right shadow terminator)
  vec3 lightDir = normalize(vec3(-0.68, 0.28, 0.68));
  float ndotl = dot(normalize(spherePos), lightDir);
  float lit = smoothstep(-0.24, 0.52, ndotl);

  // Keep ALL pouring particles 100% visible during stream & swirl;
  // only apply back-hemisphere culling smoothly as the sphere locks in
  float sphereMask = smoothstep(-0.22, 0.24, pos.z);
  float frontMask = mix(1.0, sphereMask, smoothstep(0.7, 1.0, form));

  // Halftone stipple clustering once on the sphere; full continuous stream while pouring
  float keepThreshold = mix(0.68, 0.0, lit) + (1.0 - mare) * 0.16;
  float sphereVisible = step(keepThreshold, detail);
  float visible = mix(1.0, sphereVisible, smoothstep(0.6, 0.95, form)) * frontMask;

  float dotScale = mix(0.9, 2.85, mare * (0.35 + 0.65 * lit));
  dotScale = mix(1.65, dotScale, form);
  dotScale *= (0.78 + 0.44 * rnd) * (1.0 + hoverRipple * 0.45);
  gl_PointSize = clamp(dotScale * uPixelRatio, 1.2, 6.8) * visible;

  vAlpha = visible * mix(0.75, 0.48 + 0.52 * lit, form);
  vShade = mix(0.84, 1.0, smoothstep(0.3, 0.75, mare) * (0.5 + 0.5 * lit));
  vGlow = mare * lit;
}
`;

const FRAG_SRC = `#version 300 es
precision mediump float;

in float vAlpha;
in float vShade;
in float vGlow;
out vec4 outColor;

void main() {
  if (vAlpha <= 0.01) discard;
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c);
  if (d > 0.5) discard;

  float core = 1.0 - smoothstep(0.24, 0.46, d);
  float halo = exp(-d * d * 12.0) * (0.35 + 0.45 * vGlow);
  float intensity = clamp(core + halo * 0.55, 0.0, 1.0);

  vec3 col = vec3(vShade) * (1.0 + 0.25 * vGlow);
  outColor = vec4(col, vAlpha * intensity);
}
`;

function hash3(ix: number, iy: number, iz: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise3(x: number, y: number, z: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);

  const x00 = c000 + (c100 - c000) * ux;
  const x10 = c010 + (c110 - c010) * ux;
  const x01 = c001 + (c101 - c001) * ux;
  const x11 = c011 + (c111 - c011) * ux;
  const y0 = x00 + (x10 - x00) * uy;
  const y1 = x01 + (x11 - x01) * uy;
  return y0 + (y1 - y0) * uz;
}

function fbm3(x: number, y: number, z: number): number {
  return (
    0.55 * noise3(x, y, z) +
    0.30 * noise3(x * 2.2 + 5.1, y * 2.2 - 2.3, z * 2.2 + 3.7) +
    0.15 * noise3(x * 4.7 - 1.9, y * 4.7 + 4.4, z * 4.7 - 3.2)
  );
}

function buildSphereBuffers(): { targets: Float32Array; seeds: Float32Array } {
  const targets = new Float32Array(PARTICLE_COUNT * 3);
  const seeds = new Float32Array(PARTICLE_COUNT * 4);
  const rand = mulberry32(0x4d657269);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < PARTICLE_COUNT; i++) {
    const y = 1 - (i / (PARTICLE_COUNT - 1)) * 2;
    const theta = goldenAngle * i;
    const jTheta = theta + (rand() - 0.5) * 0.025;
    const jY = Math.max(-1, Math.min(1, y + (rand() - 0.5) * 0.01));
    const jR = Math.sqrt(Math.max(0, 1 - jY * jY));
    const tx = Math.cos(jTheta) * jR;
    const tz = Math.sin(jTheta) * jR;

    const n = fbm3(tx * 2.6 + 2.4, jY * 2.6 - 1.2, tz * 2.6 + 1.7);
    const mare = Math.max(0, Math.min(1, (n - 0.2) / 0.6));

    targets[i * 3] = tx;
    targets[i * 3 + 1] = jY;
    targets[i * 3 + 2] = tz;

    seeds[i * 4] = i % 2 === 0 ? -1 : 1;
    seeds[i * 4 + 1] = rand();
    seeds[i * 4 + 2] = mare;
    seeds[i * 4 + 3] = rand();
  }

  return { targets, seeds };
}

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

/**
 * High-definition centered 3D WebGL2 stipple globe:
 * 64,000 luminous dots pour continuously from beyond both screen edges,
 * converging like two inverted cones into a crisp, shiny halftone sphere.
 */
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
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }

    const { targets, seeds } = buildSphereBuffers();

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const tBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, tBuf);
    gl.bufferData(gl.ARRAY_BUFFER, targets, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);

    const sBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sBuf);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);

    const uLoc = {
      uTime: gl.getUniformLocation(prog, "uTime"),
      uForm: gl.getUniformLocation(prog, "uForm"),
      uScroll: gl.getUniformLocation(prog, "uScroll"),
      uAspect: gl.getUniformLocation(prog, "uAspect"),
      uCenter: gl.getUniformLocation(prog, "uCenter"),
      uRadius: gl.getUniformLocation(prog, "uRadius"),
      uMouse: gl.getUniformLocation(prog, "uMouse"),
      uMouseVel: gl.getUniformLocation(prog, "uMouseVel"),
      uHover: gl.getUniformLocation(prog, "uHover"),
      uPixelRatio: gl.getUniformLocation(prog, "uPixelRatio"),
    };

    let w = 1;
    let h = 1;
    let dpr = 1;
    let inView = true;
    let raf = 0;
    let last = 0;
    let clock = reducedMotion ? 6.0 : 0;
    let form = reducedMotion ? 1 : 0;

    let targetMx = 0;
    let targetMy = 0;
    let mx = 0;
    let my = 0;
    let mvx = 0;
    let mvy = 0;
    let targetHover = 0;
    let hover = 0;

    const anchors = new Float32Array(4);

    const layout = () => {
      const r = canvas.getBoundingClientRect();
      w = Math.max(1, r.width);
      h = Math.max(1, r.height);
      dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    layout();

    const onPointerMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      targetMx = ((e.clientX - r.left) / r.width) * 2 - 1;
      targetMy = -(((e.clientY - r.top) / r.height) * 2 - 1);
      targetHover = 1;
    };
    const onPointerLeave = () => {
      targetHover = 0;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("mouseleave", onPointerLeave);

    const render = (dt: number) => {
      if (!reducedMotion) {
        clock += dt;
        if (form < 1) {
          form = Math.min(1, clock / FORM_DURATION);
        }
      }

      const smooth = 1 - Math.exp(-dt * 8.5);
      const prevMx = mx;
      const prevMy = my;
      mx += (targetMx - mx) * smooth;
      my += (targetMy - my) * smooth;
      const instVx = dt > 0 ? (mx - prevMx) / Math.max(0.008, dt) : 0;
      const instVy = dt > 0 ? (my - prevMy) / Math.max(0.008, dt) : 0;
      const velSmooth = 1 - Math.exp(-dt * 6.5);
      mvx += (Math.max(-1.0, Math.min(1.0, instVx * 0.12)) - mvx) * velSmooth;
      mvy += (Math.max(-1.0, Math.min(1.0, instVy * 0.12)) - mvy) * velSmooth;
      hover += (targetHover - hover) * (1 - Math.exp(-dt * 5.0));

      const wide = w >= 768;
      const cxNdc = 0.0;
      const cyNdc = -0.02;
      const radiusNdc = wide ? 0.74 : 0.52;
      const aspect = w / h;
      const p = progressRef.current ?? 0;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform1f(uLoc.uTime, clock);
      gl.uniform1f(uLoc.uForm, form);
      gl.uniform1f(uLoc.uScroll, p);
      gl.uniform1f(uLoc.uAspect, aspect);
      gl.uniform2f(uLoc.uCenter, cxNdc, cyNdc);
      gl.uniform1f(uLoc.uRadius, radiusNdc);
      gl.uniform2f(uLoc.uMouse, mx, my);
      gl.uniform2f(uLoc.uMouseVel, mvx, mvy);
      gl.uniform1f(uLoc.uHover, hover);
      gl.uniform1f(uLoc.uPixelRatio, dpr);

      gl.drawArrays(gl.POINTS, 0, PARTICLE_COUNT);

      anchors[0] = ((cxNdc + 1) * 0.5) * w;
      anchors[1] = ((1 - cyNdc) * 0.5) * h;
      anchors[2] = radiusNdc * 0.5 * h;
      anchors[3] = form;
      onFrameRef.current?.(anchors, p);
    };

    const running = () => !reducedMotion && inView && !pausedRef.current && !document.hidden;
    const frame = (now: number) => {
      raf = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      render(dt);
      if (running()) raf = requestAnimationFrame(frame);
    };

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

    render(0);
    sync();

    const unsub = subscribe(() => {
      if (!raf && !reducedMotion) render(0);
    });
    const ro = new ResizeObserver(() => {
      layout();
      if (!raf) render(0);
    });
    ro.observe(canvas);
    const stopDpr = watchDevicePixelRatio(() => {
      layout();
      if (!raf) render(0);
    });
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      sync();
    });
    io.observe(canvas);
    const onVis = () => sync();
    document.addEventListener("visibilitychange", onVis);

    return () => {
      controls.current = null;
      if (raf) cancelAnimationFrame(raf);
      unsub();
      ro.disconnect();
      io.disconnect();
      stopDpr();
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("mouseleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVis);
      gl.deleteBuffer(tBuf);
      gl.deleteBuffer(sBuf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [progressRef, subscribe, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}
