"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Globe } from "lucide-react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { getPublicWeather, SEEDED_WEATHER, type PublicWeatherResponse } from "@/lib/api";

export default function WeatherPage() {
  const [weather, setWeather] = useState<PublicWeatherResponse>(SEEDED_WEATHER);

  useEffect(() => {
    void (async () => {
      const res = await getPublicWeather();
      setWeather(res.data);
    })();
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <header className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            <Globe className="h-3.5 w-3.5" /> Public Model Change Index · No Login Required
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">
            AI Behaviour Weather Report
          </h1>
          <p className="mt-1 text-sm" style={{ color: "var(--muted)" }}>
            Hourly anonymized Drift Network telemetry across Claude, GPT, and Gemini agent workloads.
          </p>
        </div>

        <Link
          href="/"
          className="inline-flex w-fit items-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold text-black transition-opacity hover:opacity-90"
          style={{ backgroundColor: "var(--accent)" }}
        >
          Check if your agent is affected
          <ArrowRight className="h-4 w-4" />
        </Link>
      </header>

      {/* Systemic Shift Banner */}
      {weather.systemic_banner.active && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 sm:flex-row sm:items-center">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <div>
              <p className="font-mono text-xs font-semibold uppercase text-rose-300">
                Systemic Provider Shift Detected · {weather.systemic_banner.affected_pct}% of workloads affected
              </p>
              <p className="mt-0.5 text-sm font-medium">{weather.systemic_banner.headline}</p>
            </div>
          </div>
          <Link
            href="/"
            className="shrink-0 rounded-md border border-rose-400/50 px-3 py-1.5 font-mono text-xs text-rose-200 hover:bg-rose-500/20"
          >
            Run 60s Check →
          </Link>
        </div>
      )}

      {/* Model Stability Index Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {weather.models.map((m) => {
          const isDegraded = m.status !== "stable";
          return (
            <div
              key={m.model_id}
              className="rounded-xl border p-5"
              style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>
                    {m.provider}
                  </p>
                  <h2 className="text-lg font-bold">{m.family}</h2>
                  <p className="font-mono text-xs" style={{ color: "var(--muted)" }}>
                    {m.model_id}
                  </p>
                </div>
                <div className="text-right">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs ${
                      isDegraded
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {isDegraded ? <AlertTriangle className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                    {m.status.toUpperCase()}
                  </span>
                  <p className="mt-1 font-mono text-2xl font-bold">{m.stability_index.toFixed(1)}</p>
                </div>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-2 border-t pt-3 font-mono text-xs" style={{ borderColor: "var(--border)" }}>
                <div>
                  <dt style={{ color: "var(--muted)" }}>Tool Call Rate</dt>
                  <dd className="font-semibold">{(m.tool_call_rate * 100).toFixed(0)}%</dd>
                </div>
                <div>
                  <dt style={{ color: "var(--muted)" }}>Thinking Avg</dt>
                  <dd className="font-semibold">{m.thinking_tokens_avg} tok</dd>
                </div>
                <div>
                  <dt style={{ color: "var(--muted)" }}>Reads / Edit</dt>
                  <dd className="font-semibold">{m.file_reads_per_edit.toFixed(1)}</dd>
                </div>
                <div>
                  <dt style={{ color: "var(--muted)" }}>Refusal Rate</dt>
                  <dd className="font-semibold">{(m.refusal_rate * 100).toFixed(1)}%</dd>
                </div>
              </dl>

              {m.shift_note && (
                <p className="mt-3 rounded bg-rose-500/10 p-2 font-mono text-[11px] text-rose-300">
                  {m.shift_note}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* 24h Stability Time-Series */}
      <section
        className="rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <h2 className="text-base font-semibold">24-Hour Behavioural Stability Index (0–100)</h2>
        <p className="mt-1 text-xs" style={{ color: "var(--muted)" }}>
          Tracks E-value normalized behavioural stability across hourly fixed workload canaries.
        </p>
        <div className="mt-4 h-[320px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={weather.timeline_24h}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="hour" stroke="currentColor" fontSize={12} />
              <YAxis domain={[60, 100]} stroke="currentColor" fontSize={12} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="claude" name="Claude Sonnet 4.6" stroke="#f43f5e" strokeWidth={2.5} dot />
              <Line type="monotone" dataKey="gpt" name="GPT-5.2" stroke="#10b981" strokeWidth={2} />
              <Line type="monotone" dataKey="gemini" name="Gemini 2.5 Pro" stroke="#38bdf8" strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
