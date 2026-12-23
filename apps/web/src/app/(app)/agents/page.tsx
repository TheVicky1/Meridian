"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Button, Detail, DetailHeader, Empty, ErrorNote, Nums, SkeletonRows, Status } from "@/components/ui";
import { agentStatus, stability, useAgents, useAllAlarms, useFingerprints, useLatestStacks, useSessionCounts24h } from "@/lib/data";
import { fixed, int, longTime } from "@/lib/format";

/** All agents at once: what each runs on, how much it ran today, and how it is doing. */
export default function AgentsIndex() {
  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const org = agentsQ.org;
  const fps = useFingerprints(agents).data;
  const alarms = useAllAlarms(agents).data;
  const counts = useSessionCounts24h(agents).data;
  const stacks = useLatestStacks(agents).data;
  const openByAgent = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of alarms || []) if (a.status === "open") m[a.agent_id] = (m[a.agent_id] || 0) + 1;
    return m;
  }, [alarms]);

  const providers = Array.from(new Set((agents || []).map((a) => a.default_provider)));
  const withFallback = (agents || []).filter((a) => a.fallback_route).length;

  return (
    <Detail>
      <DetailHeader
        crumb="Agents"
        title="All agents"
        meta={org ? `${agents?.length ?? "…"} of ${org.max_agents} agents on the ${org.plan} plan` : "…"}
        actions={
          <Button variant="primary" icon="plus" href="/agents/new">
            Add agent
          </Button>
        }
      />
      {agentsQ.error && !agents ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
        </div>
      ) : !agents ? (
        <SkeletonRows n={4} />
      ) : agents.length === 0 ? (
        <div style={{ marginTop: 32 }}>
          <Empty text="No agents yet. Point one at Meridian to start recording." action={<Button href="/agents/new">Add agent</Button>} />
        </div>
      ) : (
        <>
          <Nums
            items={[
              { label: "Agents", value: org ? `${agents.length} of ${org.max_agents}` : agents.length },
              { label: "Sessions, last 24 h", value: counts ? int(Object.values(counts).reduce((n, c) => n + (c?.total || 0), 0)) : "—" },
              { label: "Open alarms", value: alarms ? alarms.filter((a) => a.status === "open").length : "—" },
              { label: "With a fallback", value: withFallback },
              { label: "Providers", value: providers.length },
            ]}
          />
          <div className="tbl-scroll" style={{ marginTop: 32 }}>
            <table className="tbl">
              <thead>
                <tr>
                  <th>Agent</th>
                  <th>Provider · model</th>
                  <th>Fallback</th>
                  <th className="r">Sessions, 24 h</th>
                  <th className="r">Stability</th>
                  <th className="pl">Status</th>
                </tr>
              </thead>
              <tbody>
                {agents.map((a) => {
                  const fp = fps?.[a.id];
                  const st = agentStatus(a, openByAgent[a.id] || 0, fp);
                  const score = stability(fp);
                  const model = stacks?.[a.id]?.model_id;
                  return (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/behaviour/${a.id}`}>{a.name}</Link>
                        <div className="fog s13">added {longTime(a.created_at)}</div>
                      </td>
                      <td>
                        <span className="fog">{a.default_provider}</span>
                        {model && <span className="mono fog"> · {model}</span>}
                      </td>
                      <td className="mono fog">{a.fallback_route || "—"}</td>
                      <td className="r">{counts ? int(counts[a.id]?.total ?? 0) : "—"}</td>
                      <td className="r">{score == null ? "—" : fixed(score, 1)}</td>
                      <td className="pl">
                        <Status label={st.label} bad={st.bad} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Detail>
  );
}
