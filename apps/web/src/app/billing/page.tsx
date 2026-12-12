"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  CreditCard,
  Download,
  KeyRound,
  Printer,
  RotateCcw,
  Shield,
} from "lucide-react";

import {
  createBillingCheckout,
  createBillingPortal,
  getMigrationCertificate,
  getOrgEntitlements,
  issueMigrationCertificate,
  listAgents,
  listAuditLogs,
  listProviderKeys,
  SEEDED_AGENT,
  SEEDED_AUDIT_LOGS,
  SEEDED_ENTITLEMENTS,
  SEEDED_MIGRATION_CERT,
  updateCircuitBreaker,
  upsertProviderKey,
  type AgentSummary,
  type AuditLogEntry,
  type MigrationCertificate,
  type OrgEntitlements,
  type ProviderKeyStatus,
} from "@/lib/api";

const PLANS = [
  {
    id: "free" as const,
    name: "Free",
    price: "$0/mo",
    features: ["1 monitored agent", "7-day session retention", "0 replays/mo", "Flight Recorder + 8-Axis Radar"],
  },
  {
    id: "pro" as const,
    name: "Pro",
    price: "$99/mo",
    features: ["5 monitored agents", "30-day session retention", "500 replays/mo", "24/7 Drift Alarm + Migration Certs"],
  },
  {
    id: "enterprise" as const,
    name: "Enterprise",
    price: "Custom",
    features: [
      "Unlimited agents & 365-day retention",
      "Attack Lab + Statistical CI Gate",
      "Circuit Breaker & Canary Rollout",
      "VPC/Self-Host, SSO/RBAC & EU AI Act Audit Trail",
    ],
  },
];

export default function BillingAndCompliancePage() {
  const [agents, setAgents] = useState<AgentSummary[]>([SEEDED_AGENT]);
  const [selectedAgentId, setSelectedAgentId] = useState(SEEDED_AGENT.id);
  const [entitlements, setEntitlements] = useState<OrgEntitlements>(SEEDED_ENTITLEMENTS);
  const [cert, setCert] = useState<MigrationCertificate>(SEEDED_MIGRATION_CERT);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(SEEDED_AUDIT_LOGS);
  const [keys, setKeys] = useState<ProviderKeyStatus[]>([{ provider: "anthropic", configured: true }]);
  const [auditFilter, setAuditFilter] = useState("");
  const [cbEnabled, setCbEnabled] = useState(true);
  const [cbState, setCbState] = useState("CLOSED");
  const [fallbackRoute, setFallbackRoute] = useState("openai/gpt-5.2");
  const [canaryPct, setCanaryPct] = useState(5);
  const [vaultProvider, setVaultProvider] = useState("anthropic");
  const [vaultKey, setVaultKey] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await listAgents();
      setAgents(res.agents);
      if (res.agents[0]) {
        setSelectedAgentId(res.agents[0].id);
        setCbEnabled(res.agents[0].circuit_breaker_enabled);
        setCbState(res.agents[0].circuit_breaker_state);
        setCanaryPct(res.agents[0].canary_rollout_pct);
      }
    })();
  }, []);

  const currentAgent = agents.find((a) => a.id === selectedAgentId) ?? SEEDED_AGENT;

  useEffect(() => {
    setCbEnabled(currentAgent.circuit_breaker_enabled);
    setCbState(currentAgent.circuit_breaker_state);
    setCanaryPct(currentAgent.canary_rollout_pct);
  }, [currentAgent]);

  useEffect(() => {
    void (async () => {
      const [ent, mc, logs, pKeys] = await Promise.all([
        getOrgEntitlements(currentAgent.org_id),
        getMigrationCertificate(selectedAgentId),
        listAuditLogs(currentAgent.org_id),
        listProviderKeys(selectedAgentId),
      ]);
      setEntitlements(ent);
      setCert(mc);
      setAuditLogs(logs);
      setKeys(pKeys);
    })();
  }, [selectedAgentId, currentAgent.org_id]);

  const filteredLogs = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.actor_id.toLowerCase().includes(q) ||
        (l.target_id || "").toLowerCase().includes(q)
    );
  }, [auditLogs, auditFilter]);

  const handleSaveBreaker = async (resetToClosed = false) => {
    try {
      const updated = await updateCircuitBreaker(selectedAgentId, {
        circuit_breaker_enabled: cbEnabled,
        circuit_breaker_state: resetToClosed ? "CLOSED" : undefined,
        fallback_route: fallbackRoute,
        canary_rollout_pct: canaryPct,
      });
      setCbState(updated.circuit_breaker_state);
      setStatusMsg(`Circuit Breaker saved (${updated.circuit_breaker_state}, canary ${updated.canary_rollout_pct}%).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to update Circuit Breaker.");
    }
  };

  const handleSaveKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey.trim()) return;
    try {
      await upsertProviderKey(selectedAgentId, { provider: vaultProvider, api_key: vaultKey.trim() });
      setKeys((prev) => [
        ...prev.filter((k) => k.provider !== vaultProvider),
        { provider: vaultProvider, configured: true },
      ]);
      setVaultKey("");
      setStatusMsg(`AES-256-GCM BYOK key rotated for ${vaultProvider}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to save provider key.");
    }
  };

  const handleIssueCertificate = async () => {
    try {
      const issued = await issueMigrationCertificate(selectedAgentId, {
        source_model: cert.source_model,
        target_model: cert.target_model,
      });
      setCert(issued);
      setStatusMsg(`Migration Certificate issued (${issued.verdict}: ${issued.source_model} -> ${issued.target_model}).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Failed to issue Migration Certificate.");
    }
  };

  const handleExportAudit = (format: "json" | "csv") => {
    const content =
      format === "json"
        ? JSON.stringify(filteredLogs, null, 2)
        : [
            "id,org_id,actor_id,action,target_id,created_at",
            ...filteredLogs.map(
              (l) => `"${l.id}","${l.org_id}","${l.actor_id}","${l.action}","${l.target_id || ""}","${l.created_at}"`
            ),
          ].join("\n");
    const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `meridian-audit-logs.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b pb-5 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--accent-fg)" }}>
            Layer 5 · Billing, Protection & EU AI Act Compliance
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Plans, BYOK Vault, Circuit Breaker & Audit Trail
          </h1>
        </div>
        <select
          aria-label="Select agent"
          value={selectedAgentId}
          onChange={(e) => setSelectedAgentId(e.target.value)}
          className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
          style={{ borderColor: "var(--border)" }}
        >
          {agents.map((a) => (
            <option key={a.id} value={a.id} className="bg-neutral-900 text-white">
              {a.name}
            </option>
          ))}
        </select>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 font-mono text-xs text-emerald-300">
          {statusMsg}
        </div>
      )}

      {/* Plan Comparison & Stripe Checkout */}
      <section className="grid gap-4 md:grid-cols-3">
        {PLANS.map((p) => {
          const isCurrent = entitlements.plan === p.id;
          return (
            <div
              key={p.id}
              className={`flex flex-col justify-between rounded-xl border p-5 ${
                isCurrent ? "border-amber-400" : ""
              }`}
              style={isCurrent ? { backgroundColor: "var(--surface)" } : { borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">{p.name}</h2>
                  {isCurrent && (
                    <span className="rounded bg-amber-400/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-300">
                      CURRENT PLAN
                    </span>
                  )}
                </div>
                <p className="mt-1 font-mono text-2xl font-bold">{p.price}</p>
                <ul className="mt-3 space-y-1.5 text-xs" style={{ color: "var(--muted)" }}>
                  {p.features.map((f) => (
                    <li key={f} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-4 flex gap-2">
                {p.id === "pro" && !isCurrent && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await createBillingCheckout(currentAgent.org_id, "pro");
                        window.open(res.checkout_url, "_blank", "noopener,noreferrer");
                        setStatusMsg(`Stripe Checkout opened: ${res.checkout_url}`);
                      } catch (err) {
                        setStatusMsg(err instanceof Error ? err.message : "Failed to start checkout.");
                      }
                    }}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold text-black"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <CreditCard className="h-3.5 w-3.5" /> Upgrade to Pro
                  </button>
                )}
                {p.id === "enterprise" && !isCurrent && (
                  <a
                    href="mailto:founders@meridian.dev?subject=Meridian%20Enterprise%20Inquiry"
                    onClick={() =>
                      setStatusMsg("Enterprise inquiry ready: founders@meridian.dev (VPC / SSO / Attack Lab)")
                    }
                    className="inline-flex w-full items-center justify-center rounded-md border px-3 py-1.5 font-mono text-xs hover:border-amber-400"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Contact Sales
                  </a>
                )}
                {isCurrent && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await createBillingPortal(currentAgent.org_id);
                        window.open(res.portal_url, "_blank", "noopener,noreferrer");
                        setStatusMsg(`Stripe Customer Portal opened: ${res.portal_url}`);
                      } catch (err) {
                        setStatusMsg(err instanceof Error ? err.message : "Failed to open billing portal.");
                      }
                    }}
                    className="w-full rounded-md border px-3 py-1.5 font-mono text-xs hover:bg-white/5"
                    style={{ borderColor: "var(--border)" }}
                  >
                    Manage Billing Portal
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Circuit Breaker & Canary Rollout */}
        <section
          className="space-y-4 rounded-xl border p-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Shield className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
              Layer 5 Circuit Breaker & Canary Rollout
            </h2>
            <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-xs">{cbState}</span>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={cbEnabled}
              onChange={(e) => setCbEnabled(e.target.checked)}
            />
            <span>Auto-failover to fallback route when critical drift fires</span>
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span style={{ color: "var(--muted)" }}>Fallback Route (provider/model)</span>
            <input
              type="text"
              value={fallbackRoute}
              onChange={(e) => setFallbackRoute(e.target.value)}
              className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
              style={{ borderColor: "var(--border)" }}
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span style={{ color: "var(--muted)" }}>Canary Rollout Percentage: {canaryPct}%</span>
            <input
              type="range"
              min={0}
              max={100}
              value={canaryPct}
              onChange={(e) => setCanaryPct(Number(e.target.value))}
            />
          </label>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSaveBreaker(false)}
              className="rounded-md px-3.5 py-1.5 text-xs font-semibold text-black"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Save Policy
            </button>
            <button
              type="button"
              onClick={() => handleSaveBreaker(true)}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono text-xs hover:bg-white/5"
              style={{ borderColor: "var(--border)" }}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Breaker
            </button>
          </div>
        </section>

        {/* BYOK AES-256-GCM Vault */}
        <section
          className="space-y-4 rounded-xl border p-5"
          style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
        >
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <KeyRound className="h-4 w-4" style={{ color: "var(--accent-fg)" }} />
            AES-256-GCM BYOK Vault (Background Canaries & Replay)
          </h2>
          <form onSubmit={handleSaveKey} className="grid gap-2 sm:grid-cols-3">
            <select
              value={vaultProvider}
              onChange={(e) => setVaultProvider(e.target.value)}
              className="rounded-md border bg-transparent px-2.5 py-1.5 font-mono text-xs"
              style={{ borderColor: "var(--border)" }}
            >
              {["anthropic", "openai", "gemini", "bedrock", "vertex", "openrouter"].map((p) => (
                <option key={p} value={p} className="bg-neutral-900 text-white">{p}</option>
              ))}
            </select>
            <input
              type="password"
              value={vaultKey}
              onChange={(e) => setVaultKey(e.target.value)}
              placeholder="sk-..."
              className="rounded-md border bg-transparent px-3 py-1.5 font-mono text-xs"
              style={{ borderColor: "var(--border)" }}
            />
            <button
              type="submit"
              className="rounded-md px-3 py-1.5 text-xs font-semibold text-black"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Encrypt & Store
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            {keys.map((k) => (
              <span
                key={k.provider}
                className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs text-emerald-300"
              >
                {k.provider}: vaulted
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* Printable Migration Certificate */}
      <section
        className="space-y-4 rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5" style={{ color: "var(--accent-fg)" }} />
            <h2 className="text-base font-semibold">
              Migration Certificate: {cert.source_model} → {cert.target_model}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded px-3 py-1 font-mono text-xs font-bold ${
                cert.verdict === "GO" ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
              }`}
            >
              {cert.verdict}
            </span>
            <button
              type="button"
              onClick={handleIssueCertificate}
              className="rounded-md px-3 py-1 text-xs font-semibold text-black"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Issue Certificate
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1 font-mono text-xs hover:bg-white/5"
              style={{ borderColor: "var(--border)" }}
            >
              <Printer className="h-3.5 w-3.5" /> Print Certificate
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4 font-mono text-xs">
          <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
            <p style={{ color: "var(--muted)" }}>Behaviour Drift (Pass^k)</p>
            <p className="mt-1 text-lg font-bold">{(cert.pass_k_rate * 100).toFixed(0)}%</p>
          </div>
          <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
            <p style={{ color: "var(--muted)" }}>Attack Lab Safety Delta</p>
            <p className="mt-1 text-lg font-bold text-emerald-400">{(cert.hijack_delta * 100).toFixed(1)}%</p>
          </div>
          <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
            <p style={{ color: "var(--muted)" }}>Monthly Cost Delta</p>
            <p className="mt-1 text-lg font-bold">{cert.cost_delta_pct}%</p>
          </div>
          <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
            <p style={{ color: "var(--muted)" }}>Latency Delta</p>
            <p className="mt-1 text-lg font-bold">{cert.latency_delta_ms} ms</p>
          </div>
        </div>
      </section>

      {/* EU AI Act Immutable Audit Logs */}
      <section
        className="space-y-4 rounded-xl border p-5"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold">EU AI Act Immutable Audit Trail</h2>
            <p className="text-xs" style={{ color: "var(--muted)" }}>
              Append-only log of key rotations, rule updates, circuit breaker trips, and billing events.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter actor or action..."
              className="rounded-md border bg-transparent px-3 py-1 font-mono text-xs outline-none"
              style={{ borderColor: "var(--border)" }}
            />
            <button
              type="button"
              onClick={() => handleExportAudit("csv")}
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-xs hover:bg-white/5"
              style={{ borderColor: "var(--border)" }}
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => handleExportAudit("json")}
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 font-mono text-xs hover:bg-white/5"
              style={{ borderColor: "var(--border)" }}
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left font-mono text-xs">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--border)", color: "var(--muted)" }}>
                <th className="py-2 pr-4">Timestamp</th>
                <th className="py-2 pr-4">Actor</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border)" }}>
              {filteredLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2.5 pr-4">{new Date(log.created_at).toLocaleString()}</td>
                  <td className="py-2.5 pr-4">{log.actor_id}</td>
                  <td className="py-2.5 pr-4 text-amber-300">{log.action}</td>
                  <td className="py-2.5 truncate max-w-md" style={{ color: "var(--muted)" }}>
                    {JSON.stringify(log.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
