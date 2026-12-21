"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Icon } from "@/components/icons";
import { Button, Dot, Empty, ErrorNote, Nums, SectionHead, Sep, Status, Tip } from "@/components/ui";
import {
  agentStatus,
  stability,
  useAgents,
  useAllAlarms,
  useFingerprints,
  useLatestStacks,
  useSessionCounts24h,
} from "@/lib/data";
import { fixed, int, shortTime } from "@/lib/format";

type Attention = { key: string; title: string; agent: string; note: string; when: string; href: string };

export default function HomePage() {
  const router = useRouter();
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const org = agentsQ.org;
  const alarmsQ = useAllAlarms(agents);
  const fps = useFingerprints(agents).data;
  const counts = useSessionCounts24h(agents).data;
  const stacks = useLatestStacks(agents).data;

  const openByAgent = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of alarmsQ.data || []) if (a.status === "open") m[a.agent_id] = (m[a.agent_id] || 0) + 1;
    return m;
  }, [alarmsQ.data]);

  const sessions24 = counts ? Object.values(counts).reduce((n, c) => n + (c?.total || 0), 0) : undefined;
  const openAlarms = alarmsQ.data?.filter((a) => a.status === "open").length;
  const tripped = agents?.filter((a) => a.circuit_breaker_state === "TRIPPED").length;

  const attention = useMemo<Attention[]>(() => {
    const out: Attention[] = [];
    for (const al of alarmsQ.data || []) {
      if (al.status !== "open") continue;
      const axes = (al.radar_diff.drifted_axes || []).length;
      out.push({
        key: al.id,
        title: "Behaviour drift detected",
        agent: al.agent.name,
        note: `${fixed(al.confidence_pct, 1)}% confidence${axes ? ` · ${axes} ${axes === 1 ? "axis" : "axes"} shifted` : ""}`,
        when: shortTime(al.started_at),
        href: `/alarms/${al.id}`,
      });
    }
    for (const a of agents || []) {
      if (a.circuit_breaker_state === "TRIPPED")
        out.push({
          key: `cb-${a.id}`,
          title: "Circuit breaker tripped",
          agent: a.name,
          note: a.fallback_route ? `Traffic on ${a.fallback_route}` : "No fallback route set",
          when: "",
          href: `/protect/${a.id}`,
        });
      const fp = fps?.[a.id];
      if (fp && fp.rule_violations.total_violations > 0) {
        const [rule, n] = Object.entries(fp.rule_violations.by_rule).sort((x, y) => y[1] - x[1])[0] || ["a rule", 0];
        out.push({
          key: `rule-${a.id}`,
          title: "Behaviour rule broken",
          agent: a.name,
          note: `“${rule}” broken ${n} ${n === 1 ? "time" : "times"}`,
          when: "",
          href: `/behaviour/${a.id}?tab=rules`,
        });
      }
    }
    return out;
  }, [alarmsQ.data, agents, fps]);

  return (
    <main className="home">
      <div className="col">
        <div className="dh">
          <div>
            <h1 className="title" style={{ margin: 0 }}>
              Home
            </h1>
            <p className="sub">
              {org ? (
                <>
                  {org.name}
                  <Sep />
                  {org.plan.charAt(0).toUpperCase() + org.plan.slice(1)} plan
                  <Sep />
                  {agents ? `${agents.length} of ${org.max_agents} agents` : "…"}
                </>
              ) : (
                "Loading your organisation…"
              )}
            </p>
          </div>
          <div className="acts">
            <Button href="/agents">All agents</Button>
            <Button variant="primary" icon="plus" href="/agents/new">
              Add agent
            </Button>
          </div>
        </div>

        {agentsQ.error ? (
          <div style={{ marginTop: 32 }}>
            <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
          </div>
        ) : (
          <Nums
            items={[
              { label: "Agents", value: agents ? agents.length : "—" },
              { label: "Sessions, last 24 h", value: sessions24 != null ? int(sessions24) : "—" },
              { label: "Open alarms", value: openAlarms ?? "—" },
              { label: "Breakers tripped", value: tripped ?? "—" },
            ]}
          />
        )}

        <section aria-label="Needs attention">
          <SectionHead
            title="Needs attention"
            count={attention.length}
            right={
              <Link href="/alarms" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                All alarms <Icon name="right" size={16} />
              </Link>
            }
          />
          {attention.length === 0 ? (
            <p className="fog" style={{ margin: "12px 0 0" }}>
              {agents && alarmsQ.data ? "Nothing needs you right now." : "Checking alarms, breakers and rules…"}
            </p>
          ) : (
            <div className="alist" style={{ marginTop: 8 }}>
              {attention.slice(0, 3).map((a) => (
                <Link key={a.key} href={a.href} className="ar">
                  <Dot />
                  <span className="ell">{a.title}</span>
                  <span className="fog ell">{a.agent}</span>
                  <span className="fog s13 ell">{a.note}</span>
                  <span className="fog s13 tn" style={{ textAlign: "right" }}>
                    {a.when}
                  </span>
                  <span className="fog" style={{ justifySelf: "end" }}>
                    <Icon name="right" size={16} />
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-label="Fleet">
          <SectionHead title="Fleet" count={agents?.length} />
          <div style={{ height: 12 }} />
          {agents && agents.length === 0 ? (
            <Empty text="No agents yet. Point one at Meridian to start recording." action={<Button href="/agents/new">Add agent</Button>} />
          ) : (
            <div className="tbl-scroll">
              <table className="tbl">
                <thead>
                  <tr>
                    <th style={{ width: 240 }}>Agent</th>
                    <th>Provider · model</th>
                    <th className="r">Sessions, 24 h</th>
                    <th className="r">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        Stability
                        <Tip title="Stability">How closely an agent behaves like its own baseline, out of 100.</Tip>
                      </span>
                    </th>
                    <th className="pl" style={{ width: 220 }}>
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(agents || []).map((a) => {
                    const fp = fps?.[a.id];
                    const st = agentStatus(a, openByAgent[a.id] || 0, fp);
                    const score = stability(fp);
                    const model = stacks?.[a.id]?.model_id;
                    return (
                      <tr key={a.id} className="link" onClick={() => router.push(`/behaviour/${a.id}`)}>
                        <td>
                          <Link href={`/behaviour/${a.id}`} onClick={(e) => e.stopPropagation()}>
                            {a.name}
                          </Link>
                        </td>
                        <td>
                          <span className="fog">{a.default_provider}</span>
                          {model && (
                            <>
                              <Sep />
                              <span className="mono fog">{model}</span>
                            </>
                          )}
                        </td>
                        <td className="r">{counts ? int(counts[a.id]?.total ?? 0) : "—"}</td>
                        <td className="r">{score == null ? "—" : fixed(score, 1)}</td>
                        <td className="pl">
                          <Status label={st.label} bad={st.bad} />
                        </td>
                      </tr>
                    );
                  })}
                  {!agents &&
                    !agentsQ.error &&
                    Array.from({ length: 3 }, (_, i) => (
                      <tr key={i}>
                        <td colSpan={5}>
                          <div className="sk" style={{ padding: "0", height: 10 }}>
                            <i style={{ width: `${40 + i * 10}%` }} />
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
