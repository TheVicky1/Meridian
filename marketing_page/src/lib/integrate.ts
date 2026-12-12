/** SPEC §3.8 — data and motion schedule for the Integrate section. */

export type Provider = {
  id: string;
  label: string;
  envVar: string;
  /** The provider's own base URL (the `-` line). */
  from: string;
  /** Meridian's proxy URL (the `+` line). */
  to: string;
};

export const PROVIDERS: Provider[] = [
  {
    id: "openai",
    label: "OpenAI",
    envVar: "OPENAI_BASE_URL",
    from: "https://api.openai.com/v1",
    to: "https://proxy.meridian.dev/a/ag_9f2a/openai/v1",
  },
  {
    id: "anthropic",
    label: "Anthropic",
    envVar: "ANTHROPIC_BASE_URL",
    from: "https://api.anthropic.com/v1",
    to: "https://proxy.meridian.dev/a/ag_9f2a/anthropic/v1",
  },
  {
    id: "gemini",
    label: "Gemini",
    envVar: "GEMINI_BASE_URL",
    from: "https://generativelanguage.googleapis.com/v1beta",
    to: "https://proxy.meridian.dev/a/ag_9f2a/gemini/v1beta",
  },
];

/** The text the copy button puts on the clipboard: the `+` line, unmarked. */
export const copyValue = (p: Provider) => `${p.envVar}=${p.to}`;

/**
 * Split `to` into the part shared with `from` at each end and the changed
 * middle. Shared ends are snapped to whole `/` segments so the highlight never
 * starts or stops mid-word.
 */
export function splitChanged(from: string, to: string): { head: string; changed: string; tail: string } {
  const max = Math.min(from.length, to.length);
  let p = 0;
  while (p < max && from[p] === to[p]) p++;
  p = to.lastIndexOf("/", p - 1) + 1; // after the last shared "/"
  let s = 0;
  while (s < max - p && from[from.length - 1 - s] === to[to.length - 1 - s]) s++;
  let tailStart = to.length - s;
  const slash = to.indexOf("/", tailStart);
  tailStart = s === 0 || slash === -1 ? to.length : slash; // from the first shared "/"
  return { head: to.slice(0, p), changed: to.slice(p, tailStart), tail: to.slice(tailStart) };
}

/** Path-diagram timing, in seconds. */
export const PATH_TIMING = {
  /** A request leaves the agent every `period`. */
  period: 1.1,
  /** Agent → provider. */
  travel: 2.8,
  /** Proxy → recorder, for the async copy. */
  teeTravel: 1.8,
  /** Copies leave the proxy 0.15–0.55s after their request passed it. */
  teeDelayMin: 0.15,
  teeDelaySpan: 0.4,
  /** Upper bound of simultaneous packets per kind (SVG node pool). */
  pool: 4,
} as const;

const EDGE = 0.06;

/** Deterministic 0..1 hash of a packet id. */
const hash = (n: number) => {
  const x = Math.sin(n * 12.9898 + 1.3) * 43758.5453;
  return x - Math.floor(x);
};

export type MainPacket = { id: number; u: number; alpha: number };
export type TeePacket = { id: number; v: number; alpha: number };

/** Requests on the main line at time `t`: `u` 0 = agent, 0.5 = proxy, 1 = provider. */
export function mainPackets(t: number): MainPacket[] {
  const { period, travel } = PATH_TIMING;
  const out: MainPacket[] = [];
  const last = Math.floor(t / period);
  for (let id = Math.max(0, last - PATH_TIMING.pool + 1); id <= last; id++) {
    const u = (t - id * period) / travel;
    if (u < 0 || u > 1) continue;
    out.push({ id, u, alpha: Math.min(1, u / EDGE, (1 - u) / EDGE) });
  }
  return out;
}

/** Async copies on the tee at time `t`: `v` 0 = proxy, 1 = recorder. */
export function teePackets(t: number): TeePacket[] {
  const { period, travel, teeTravel, teeDelayMin, teeDelaySpan } = PATH_TIMING;
  const out: TeePacket[] = [];
  const last = Math.floor(t / period);
  for (let id = Math.max(0, last - PATH_TIMING.pool + 1); id <= last; id++) {
    const start = id * period + travel / 2 + teeDelayMin + teeDelaySpan * hash(id);
    const v = (t - start) / teeTravel;
    if (v < 0 || v > 1) continue;
    out.push({ id, v, alpha: Math.min(1, v / EDGE, (1 - v) / 0.2) });
  }
  return out;
}
