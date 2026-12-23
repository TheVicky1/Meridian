"use client";

import { useState } from "react";
import { Button, useToast, WriteButton } from "@/components/ui";
import { getEvidencePack, runBisect, type Bisect } from "@/lib/api";
import type { AlarmRow } from "@/lib/data";
import { invalidate } from "@/lib/query";
import { friendlyError } from "./alarmUtil";

const DIM_LABEL: Record<string, string> = {
  effort: "Reasoning effort",
  model: "Model version",
  prompt: "System prompt",
  tools: "Tool schema",
};
const DIMS = ["effort", "model", "prompt", "tools"];

type Attr = { dim: string; share: number; detail?: string };

/** Bisect results are not stored on the alarm, so keep them for the session. */
const bisectCache = new Map<string, Bisect>();

/** "reasoning_effort: high -> medium" → "high → medium"; "Unchanged" → "unchanged". */
function plainDetail(d: string): string {
  if (/^unchanged$/i.test(d)) return "unchanged";
  if (/hash modified$/.test(d)) return "hash changed";
  return d.replace(/^[a-z_]+:\s*/, "").replace("->", "→");
}

function attribution(alarm: AlarmRow, bisect?: Bisect): Attr[] | null {
  // The worker stores shares that already sum to 1; the API's bisect returns raw blame scores.
  if (
    alarm.bisect_attribution &&
    Object.keys(alarm.bisect_attribution).length
  ) {
    const entries = Object.entries(alarm.bisect_attribution).filter(
      ([, v]) => typeof v === "number",
    );
    const total = entries.reduce((s, [, v]) => s + v, 0) || 1;
    return entries.map(([dim, v]) => ({ dim, share: v / total }));
  }
  if (bisect) {
    const total = bisect.dimensions.reduce((s, d) => s + d.blame_score, 0) || 1;
    return bisect.dimensions.map((d) => ({
      dim: d.dimension,
      share: d.blame_score / total,
      detail: plainDetail(d.detail),
    }));
  }
  return null;
}

export function AlarmCause({ alarm }: { alarm: AlarmRow }) {
  const toast = useToast();
  const [bisect, setBisect] = useState<Bisect | undefined>(() =>
    bisectCache.get(alarm.id),
  );
  const [running, setRunning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const rows = attribution(alarm, bisect)?.sort(
    (a, b) => DIMS.indexOf(a.dim) - DIMS.indexOf(b.dim),
  );
  const top = rows?.reduce((m, r) => (r.share > m.share ? r : m), rows[0]);
  const evidence =
    alarm.evidence_pack.plain_english_report || alarm.radar_diff.summary;

  const onBisect = async () => {
    setRunning(true);
    try {
      const res = await runBisect(alarm.agent_id, alarm.id);
      bisectCache.set(alarm.id, res);
      setBisect(res);
      invalidate("alarms:");
      toast.show(
        `Stack bisect finished. Main cause: ${(DIM_LABEL[res.primary_cause] || res.primary_cause).toLowerCase()}.`,
      );
    } catch (e) {
      toast.show(friendlyError(e), { bad: true });
    } finally {
      setRunning(false);
    }
  };

  const onExport = async () => {
    setExporting(true);
    try {
      const pack = await getEvidencePack(alarm.id);
      const name = `meridian-evidence-pack-${alarm.id}.json`;
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(pack, null, 2)], { type: "application/json" }),
      );
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.show(`Saved ${name}`);
    } catch (e) {
      toast.show(friendlyError(e), { bad: true });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="sh" style={{ marginTop: 32 }}>
        <b>What changed</b>
      </div>
      <p className="cap">
        Share of the drift each input explains, from replaying sessions with
        only that input changed.
      </p>
      {rows ? (
        <div style={{ display: "grid", gap: 4, maxWidth: "var(--block)" }}>
          {rows.map((r) => {
            const lead = r === top;
            return (
              <div
                key={r.dim}
                style={{
                  display: "grid",
                  gridTemplateColumns: "200px 1fr 48px",
                  gap: 24,
                  alignItems: "center",
                  minHeight: 56,
                }}
              >
                <div>
                  <div>{DIM_LABEL[r.dim] || r.dim}</div>
                  {r.detail && <div className="fog s13">{r.detail}</div>}
                </div>
                <div className="bar">
                  <i
                    style={{
                      width: `${Math.max(r.share * 100, 1)}%`,
                      background: lead ? "var(--paper)" : "#4a4a45",
                    }}
                  />
                </div>
                <span
                  className={`tn ${lead ? "" : "fog"}`}
                  style={{ textAlign: "right" }}
                >
                  {Math.round(r.share * 100)}%
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="empty" style={{ maxWidth: "var(--block)" }}>
          No stack bisect for this alarm yet. Run one to see which input changed
          the behaviour.
        </div>
      )}

      <div className="sh">
        <b>Evidence</b>
      </div>
      <p style={{ maxWidth: 760, color: "var(--mist)", margin: "8px 0 0" }}>
        {evidence || "The evidence pack has no written summary for this alarm."}
      </p>
      <div
        style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 24 }}
      >
        <WriteButton onClick={onBisect} disabled={running}>
          {running
            ? "Running bisect…"
            : rows
              ? "Run stack bisect again"
              : "Run stack bisect"}
        </WriteButton>
        <Button onClick={onExport} disabled={exporting}>
          Export signed evidence pack
        </Button>
        <span className="fog s13" style={{ marginLeft: 8 }}>
          Signed with HMAC-SHA256
        </span>
      </div>
    </>
  );
}
