"use client";

export type GlyphKind = "read" | "edit" | "test";

/** The action sequence every run performed. */
const SEQUENCE: readonly GlyphKind[] = ["read", "read", "read", "read", "read", "read", "edit", "test"];
/** The drifted run keeps only `read read edit`: four reads and the test collapse away. */
const KEPT_WHEN_DRIFTED = new Set([0, 1, 6]);
const ROWS = 5;
const DRIFT_ROW = 3; // row 4

/** A single action glyph: read 12×28 paper, edit 12×44 signal, test 12×34 outline (≈70% on mobile). */
export function Glyph({ kind, drifted = false }: { kind: GlyphKind; drifted?: boolean }) {
  return <span className="thesis-glyph" data-kind={kind} data-drifted={drifted || undefined} />;
}

/**
 * "What it did": the same eight tool calls in every run, aligned into one
 * pattern. When `drifted`, row 4 collapses to `read read edit` and turns red.
 */
export default function DidPanel({ drifted }: { drifted: boolean }) {
  return (
    <ol>
      {Array.from({ length: ROWS }, (_, row) => {
        const driftRow = row === DRIFT_ROW;
        const isDriftRow = driftRow && drifted;
        return (
          <li
            key={row}
            data-drift-row={driftRow || undefined}
            className="flex h-16 items-center justify-between border-t border-rule-night px-5 first:border-t-0 md:px-6"
          >
            <span className="thesis-glyphs flex items-end">
              {SEQUENCE.map((kind, i) => (
                <span
                  key={i}
                  className="thesis-slot"
                  data-drop={(driftRow && !KEPT_WHEN_DRIFTED.has(i)) || undefined}
                  data-gone={(isDriftRow && !KEPT_WHEN_DRIFTED.has(i)) || undefined}
                >
                  <Glyph kind={kind} drifted={isDriftRow} />
                </span>
              ))}
            </span>
            {driftRow && (
              <span
                className="thesis-note font-mono text-[12px] text-drift"
                data-shown={drifted || undefined}
              >
                6 → 2 reads
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The three glyph kinds, labelled once under the panel. */
export function GlyphLegend() {
  return (
    <ul aria-hidden="true" className="flex items-center gap-6 font-mono text-[12px] text-fog">
      {(["read", "edit", "test"] as const).map((kind) => (
        <li key={kind} className="thesis-legend-item flex items-center gap-2">
          <Glyph kind={kind} />
          <span className="leading-none">{kind}</span>
        </li>
      ))}
    </ul>
  );
}
