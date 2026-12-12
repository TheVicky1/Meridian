"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const CIPHER_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789^*#@!%&$";

function randomGlyph(exclude: string): string {
  const idx = Math.floor(Math.random() * CIPHER_GLYPHS.length);
  const ch = CIPHER_GLYPHS[idx] ?? "X";
  if (ch === exclude) {
    return CIPHER_GLYPHS[(idx + 1) % CIPHER_GLYPHS.length] ?? "#";
  }
  return ch;
}

/**
 * Cipher-flipper text animation (inspired by MetaCognition's nav & header
 * scramble): characters cycle through uppercase/digits/symbols left-to-right
 * and resolve cleanly back to `text`.
 */
export default function ScrambleText({
  text,
  durationMs = 720,
  stepIntervalMs = 55,
  triggerOnHover = true,
  triggerWhen,
  className = "",
}: {
  text: string;
  durationMs?: number;
  stepIntervalMs?: number;
  triggerOnHover?: boolean;
  triggerWhen?: boolean;
  className?: string;
}) {
  const [display, setDisplay] = useState(text);
  const rafRef = useRef<number | null>(null);
  const prevTriggerRef = useRef<boolean>(false);

  const runScramble = useCallback(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(text);
      return;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const start = performance.now();
    let lastGlyphTick = 0;
    const len = text.length;
    let cachedGlyphs = Array.from({ length: len }, (_, i) =>
      randomGlyph((text[i] ?? "").toUpperCase())
    );

    const tick = (now: number) => {
      const elapsed = now - start;
      const rawProgress = Math.min(1, elapsed / durationMs);
      // Smooth ease-out curve so characters resolve calmly and land cleanly.
      const eased = 1 - Math.pow(1 - rawProgress, 3);
      const resolvedCount = Math.floor(eased * len);

      if (rawProgress >= 1) {
        setDisplay(text);
        rafRef.current = null;
        return;
      }

      if (now - lastGlyphTick >= stepIntervalMs) {
        lastGlyphTick = now;
        cachedGlyphs = cachedGlyphs.map((prev, i) =>
          i < resolvedCount ? (text[i] ?? prev) : randomGlyph((text[i] ?? "").toUpperCase())
        );
      }

      let next = "";
      for (let i = 0; i < len; i++) {
        const ch = text[i] ?? "";
        if (ch === " " || ch === "\n" || i < resolvedCount) {
          next += ch;
        } else {
          next += cachedGlyphs[i] ?? ch;
        }
      }
      setDisplay(next);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [durationMs, stepIntervalMs, text]);

  useEffect(() => {
    setDisplay(text);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [text]);

  useEffect(() => {
    if (triggerWhen && !prevTriggerRef.current) {
      runScramble();
    }
    prevTriggerRef.current = Boolean(triggerWhen);
  }, [triggerWhen, runScramble]);

  return (
    <span
      className={className}
      onMouseEnter={triggerOnHover ? runScramble : undefined}
      onFocus={triggerOnHover ? runScramble : undefined}
    >
      {display}
    </span>
  );
}
