import { OnboardingWizard } from "@/components/OnboardingWizard";

const LAYERS = [
  { id: "0", name: "Flight Recorder", status: "Active", desc: "<5ms fail-open SSE proxy + Open Cassette v1.0" },
  { id: "1", name: "Behaviour Fingerprint", status: "Active", desc: "8-axis action profile + Coding-Agent Pack + Rules" },
  { id: "2", name: "Drift Alarm", status: "Active", desc: "Noise Floor + Energy Distance + E-Values + BH-FDR" },
  { id: "3", name: "Replay & Attack Lab", status: "Active", desc: "5-Rung Mock Ladder + Write-Safety Guard + Pass^k" },
  { id: "4", name: "Root Cause", status: "Active", desc: "Stack Bisect + Counterfactual Blame + Evidence Pack" },
  { id: "5", name: "Auto-Protect", status: "Ready", desc: "Circuit Breaker failover + Statistical CI Gate" },
];

export default function OverviewPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-col justify-between gap-4 border-b pb-6 sm:flex-row sm:items-end" style={{ borderColor: "var(--border)" }}>
        <div>
          <p className="font-mono text-xs uppercase tracking-widest" style={{ color: "var(--muted)" }}>
            Meridian Control Plane
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight">
            The black box recorder for AI agents.
          </h1>
        </div>
        <span
          className="inline-flex w-fit items-center gap-2 rounded-full px-3 py-1 font-mono text-xs font-semibold text-black"
          style={{ backgroundColor: "var(--accent)" }}
        >
          detect · replay · prove
        </span>
      </div>

      <OnboardingWizard />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {LAYERS.map((layer) => (
          <div
            key={layer.id}
            className="rounded-lg border p-5 transition-colors"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="font-mono text-xs uppercase" style={{ color: "var(--muted)" }}>
                Layer {layer.id}
              </span>
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 font-mono text-xs text-emerald-400">
                {layer.status}
              </span>
            </div>
            <h2 className="text-base font-semibold">{layer.name}</h2>
            <p className="mt-1.5 text-sm" style={{ color: "var(--muted)" }}>
              {layer.desc}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
