"use client";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { PROVIDERS, copyValue, splitChanged } from "@/lib/integrate";

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** SPEC §3.8 — the one-line diff, per provider, with underline tabs and a copy button. */
export default function DiffBlock() {
  const [active, setActive] = useState(0);
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copied = status === "copied";
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const base = useId();
  const p = PROVIDERS[active];
  const { head, changed, tail } = splitChanged(p.from, p.to);

  useEffect(() => () => clearTimeout(timer.current), []);

  const select = (i: number) => {
    const k = (i + PROVIDERS.length) % PROVIDERS.length;
    setActive(k);
    setStatus("idle");
    tabs.current[k]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === "ArrowRight") select(i + 1);
    else if (e.key === "ArrowLeft") select(i - 1);
    else if (e.key === "Home") select(0);
    else if (e.key === "End") select(PROVIDERS.length - 1);
    else return;
    e.preventDefault();
  };

  const copy = async () => {
    const ok = await writeClipboard(copyValue(p));
    setStatus(ok ? "copied" : "failed");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus("idle"), ok ? 1800 : 2600);
  };

  return (
    <div className="border border-rule-night">
      <div className="flex items-stretch justify-between border-b border-rule-night pl-4 md:pl-5">
        <div role="tablist" aria-label="Provider" className="flex gap-6">
          {PROVIDERS.map((q, i) => {
            const on = i === active;
            return (
              <button
                key={q.id}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`${base}-tab-${q.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={`${base}-panel`}
                tabIndex={on ? 0 : -1}
                data-on={on || undefined}
                onClick={() => select(i)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className="diff-tab"
              >
                {q.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-1 pr-1.5">
          <span aria-live="polite" className="text-[13px] text-fog">
            {status === "copied" ? "Copied" : status === "failed" ? "Copy failed" : ""}
          </span>
          <button
            type="button"
            onClick={copy}
            aria-label={`Copy ${p.envVar}`}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-fog transition-colors duration-300 hover:text-paper"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" aria-hidden="true">
              {copied ? (
                <path d="M3.5 8.5l3 3 6-7" />
              ) : (
                <>
                  <rect x="5.5" y="5.5" width="8" height="8" />
                  <path d="M10.5 3.5v-1h-8v8h1" />
                </>
              )}
            </svg>
          </button>
        </div>
      </div>

      <div
        id={`${base}-panel`}
        role="tabpanel"
        aria-labelledby={`${base}-tab-${p.id}`}
        tabIndex={0}
        className="overflow-x-auto py-5 font-mono [font-variant-ligatures:none] text-[13px] leading-[1.7] md:py-7 md:leading-[2] md:text-[15px]"
      >
        {/* Phones wrap the URL under a hanging marker; md+ keeps one line (scrolls if needed). */}
        <pre className="px-4 md:w-max md:min-w-full md:px-5">
          <code className="flex flex-col gap-2 md:gap-0">
            <span className="diff-line text-fog">
              <span className="text-drift" aria-hidden="true">-</span>
              <span className="sr-only">Removed: </span>
              <span>
                {p.envVar}={p.from}
              </span>
            </span>
            <span className="diff-line text-paper">
              <span className="text-signal" aria-hidden="true">+</span>
              <span className="sr-only">Added: </span>
              <span>
                {p.envVar}={head}
                <span className="diff-changed">{changed}</span>
                {tail}
              </span>
            </span>
          </code>
        </pre>
      </div>
    </div>
  );
}
