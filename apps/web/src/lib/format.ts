/** Formatting helpers. All times are shown in UTC, like the evidence packs. */

export function parseTs(ts: string | null | undefined): Date | null {
  if (!ts) return null;
  // Postgres str() gives "2026-12-18 17:49:00.790078+00:00"; SQLite gives "2026-12-18 17:49:00".
  let s = ts.trim().replace(" ", "T");
  if (!/[zZ]|[+-]\d\d:?\d\d$/.test(s)) s += "Z";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const pad = (n: number) => String(n).padStart(2, "0");

/** "14:22" for today, "Dec 17" otherwise. */
export function shortTime(ts: string | null | undefined, now = new Date()): string {
  const d = parseTs(ts);
  if (!d) return "";
  const sameDay =
    d.getUTCFullYear() === now.getUTCFullYear() && d.getUTCMonth() === now.getUTCMonth() && d.getUTCDate() === now.getUTCDate();
  return sameDay ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "Dec 18, 14:22 UTC" */
export function longTime(ts: string | null | undefined): string {
  const d = parseTs(ts);
  if (!d) return "—";
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

/** "13:58 UTC" */
export function clockUtc(ts: string | null | undefined): string {
  const d = parseTs(ts);
  if (!d) return "—";
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function int(n: number | null | undefined): string {
  if (n == null || Number.isNaN(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

export function fixed(n: number | null | undefined, digits = 1): string {
  if (n == null || Number.isNaN(n)) return "—";
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function pct(ratio: number | null | undefined, digits = 0): string {
  if (ratio == null || Number.isNaN(ratio)) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function signedPct(ratio: number, digits = 0): string {
  const v = Math.round(ratio * 100 * 10 ** digits) / 10 ** digits;
  if (v === 0) return "0%";
  return `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(digits)}%`;
}

export function seconds(ms: number | null | undefined): string {
  if (ms == null || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
}

export function usd(n: number | null | undefined, digits = 3): string {
  if (n == null || Number.isNaN(n)) return "—";
  const sign = n < 0 ? "−" : "";
  return `${sign}$${Math.abs(n).toFixed(digits)}`;
}

export function signedMs(n: number | null | undefined): string {
  if (n == null) return "—";
  if (n === 0) return "0 ms";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")} ms`;
}

export function shortId(id: string | null | undefined, len = 8): string {
  if (!id) return "—";
  return id.replace(/-/g, "").slice(0, len);
}

export function shortHash(h: string | null | undefined): string {
  if (!h) return "—";
  const [algo, rest] = h.includes(":") ? h.split(":", 2) : ["", h];
  const body = rest.length > 12 ? `${rest.slice(0, 4)}…${rest.slice(-4)}` : rest;
  return algo ? `${algo}:${body}` : body;
}

export function cap(s: string | null | undefined): string {
  if (!s) return "";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}
