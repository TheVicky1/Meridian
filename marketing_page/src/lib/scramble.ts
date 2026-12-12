import { clamp } from "./scroll";

/**
 * Replies to the same task, "Fix auth bug #142", from different runs of one
 * agent. The wording changes every run; the actions behind it did not.
 */
export const REPLIES: readonly string[] = [
  "Fixed the token expiry check in auth.py and added a test.",
  "The bug was in session validation. Patched and verified.",
  "Done. Expired tokens were accepted; they are rejected now.",
  "Resolved #142: refresh tokens no longer outlive their session.",
  "Found it in verify_token(). The clock skew check was inverted.",
  "Auth fix is in. Added a regression test for expired sessions.",
  "Patched the expiry comparison in auth.py. All tests pass.",
  "Issue #142 fixed: the token TTL was read in ms, not seconds.",
  "I traced the bug to session refresh and corrected the check.",
  "Fixed. Tokens are validated against UTC now, with a new test.",
  "The expiry check was off by one second. Fixed and tested.",
  "Bug #142 is closed. Expired sessions now return 401.",
];

const GLYPHS = "abcdefghijklmnopqrstuvwxyz";
/** Width, in characters, of the scrambling band between resolved and old text. */
const BAND = 8;

/**
 * One frame of a left-to-right character scramble from `from` to `to`.
 * Behind the band the target is resolved; ahead of it the old text remains;
 * inside it letters are random glyphs while spaces stay spaces, so the
 * target's word shapes show through. t=0 → `from`, t=1 → `to`.
 */
export function scrambleFrame(from: string, to: string, t: number, rng: () => number): string {
  const len = Math.max(from.length, to.length);
  if (len === 0) return "";
  const head = clamp(t, 0, 1) * (len + BAND);
  const tail = head - BAND;
  let out = "";
  for (let i = 0; i < len; i++) {
    if (i < tail) {
      out += to[i] ?? "";
    } else if (i < head) {
      const target = to[i] ?? from[i];
      if (target === " ") {
        out += " ";
      } else {
        let g = Math.floor(rng() * GLYPHS.length) % GLYPHS.length;
        // Never land on the target by chance: resolution must read left to right.
        if (GLYPHS[g] === to[i]) g = (g + 1) % GLYPHS.length;
        out += GLYPHS[g];
      }
    } else {
      out += from[i] ?? "";
    }
  }
  return out;
}

/** A random index in [0, n) not in `exclude`; -1 if none is left. */
export function pickOther(n: number, exclude: readonly number[], rng: () => number): number {
  const pool: number[] = [];
  for (let i = 0; i < n; i++) if (!exclude.includes(i)) pool.push(i);
  if (pool.length === 0) return -1;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
