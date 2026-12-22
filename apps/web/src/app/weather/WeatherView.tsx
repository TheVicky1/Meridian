"use client";

import { Logo } from "@/components/icons";
import { Button, Dot, ErrorNote, SectionHead, SkeletonRows, Tip } from "@/components/ui";
import { getWeather, type Weather } from "@/lib/api";
import { cap, clockUtc, fixed, int, pct } from "@/lib/format";
import { useQuery } from "@/lib/query";
import { SERIES, StabilityChart, type Series } from "./StabilityChart";

const DOCS_URL = "https://github.com/TheVicky1/Meridian";

export function WeatherView() {
  const q = useQuery("weather", getWeather, { refreshMs: 60_000 });
  return (
    <div style={{ minHeight: "100vh", background: "var(--night)" }}>
      <header
        style={{ height: 64, borderBottom: "1px solid var(--rule)", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 40px", gap: 16 }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <Logo size={20} />
          <span style={{ font: "500 17px/24px var(--font-title)", letterSpacing: "-0.01em" }}>Meridian</span>
          <span className="fog ell" style={{ marginLeft: 12 }}>
            Model weather
          </span>
        </span>
        <span className="acts">
          <Button variant="ghost" href={DOCS_URL} external>
            Docs
          </Button>
          <Button variant="primary" href="/">
            Open app
          </Button>
        </span>
      </header>
      <main className="col" style={{ padding: "56px 40px 80px", boxSizing: "content-box" }}>
        <h1 className="title" style={{ margin: 0 }}>
          Model weather
        </h1>
        {q.error ? (
          <div style={{ marginTop: 32 }}>
            <ErrorNote error={q.error} onRetry={() => q.reload()} />
          </div>
        ) : !q.data ? (
          <div style={{ marginTop: 24 }}>
            <SkeletonRows n={4} />
          </div>
        ) : (
          <Report w={q.data} />
        )}
      </main>
    </div>
  );
}

function seriesFor(family: string | undefined): Series | null {
  const key = family?.trim().toLowerCase();
  return key && (SERIES as readonly string[]).includes(key) ? (key as Series) : null;
}

function Report({ w }: { w: Weather }) {
  const degraded = w.models.find((m) => m.status.toLowerCase() === "degraded");
  // The 24-hour timeline only has Claude, GPT and Gemini lines; any other family falls back to Claude.
  const known = seriesFor(degraded?.family);
  const series: Series = known ?? "claude";
  const family = known && degraded ? degraded.family : "Claude";
  return (
    <>
      {w.systemic_banner.active ? (
        <>
          <p className="sub" style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8, color: "var(--paper)" }}>
            <Dot />
            <span>{w.systemic_banner.headline.replace(/\.$/, "")}.</span>
          </p>
          <p className="fog s13" style={{ margin: "4px 0 0 16px" }}>
            Measured across agents that share anonymous behaviour stats<span className="dt">·</span>updated {clockUtc(w.generated_at)}
          </p>
        </>
      ) : (
        <p className="sub" style={{ marginTop: 8 }}>
          No shift across providers right now<span className="dt">·</span>updated {clockUtc(w.generated_at)}
        </p>
      )}

      <div className="tbl-scroll" style={{ marginTop: 40 }}>
        <table className="tbl">
          <thead>
            <tr>
              <th>Model</th>
              <th className="r">
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  Stability
                  <Tip title="Stability">How closely a model behaves like its own baseline, out of 100. Higher is steadier.</Tip>
                </span>
              </th>
              <th className="r">Tool-call rate</th>
              <th className="r">Thinking tokens</th>
              <th className="r">Reads per edit</th>
              <th className="r">Refusal rate</th>
            </tr>
          </thead>
          <tbody>
            {w.models.map((m) => {
              const bad = m.status.toLowerCase() === "degraded";
              return (
                <tr key={m.model_id}>
                  <td style={{ height: 64, whiteSpace: "normal" }}>
                    <div>
                      {m.family} <span className="mono fog" style={{ marginLeft: 6 }}>{m.model_id}</span>
                    </div>
                    <div className={`s13 st ${bad ? "" : "q"}`} style={{ marginTop: 2 }}>
                      {bad && <Dot />}
                      {cap(m.status)}
                      {m.shift_note && <span className="fog">{m.shift_note}</span>}
                    </div>
                  </td>
                  <td className="r">{fixed(m.stability_index, 1)}</td>
                  <td className="r">{pct(m.tool_call_rate)}</td>
                  <td className="r">{int(m.thinking_tokens_avg)}</td>
                  <td className="r">{fixed(m.file_reads_per_edit, 1)}</td>
                  <td className="r">{pct(m.refusal_rate, 1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={{ marginTop: 48 }}>
        <SectionHead title={`${family} stability, last 24 hours`} right="Out of 100 · higher is steadier" />
        <StabilityChart points={w.timeline_24h} series={series} degraded={!!known} />
      </div>
    </>
  );
}
