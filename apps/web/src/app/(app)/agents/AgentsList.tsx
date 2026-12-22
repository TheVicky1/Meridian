"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ErrorNote, IconButton, ListPane, Row, SearchBox, SkeletonRows } from "@/components/ui";
import { agentStatus, useAgents, useAllAlarms, useFingerprints, useLatestStacks, useSessionCounts24h } from "@/lib/data";
import { cap, int } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";

export function AgentsList() {
  const router = useRouter();
  const params = useParams<{ id?: string }>();
  // /agents/new?id=… marks the agent that was just created.
  const createdId = useSearchParams().get("id");
  const selectedId = params.id || createdId || "";
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");

  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const org = agentsQ.org;
  const alarms = useAllAlarms(agents).data;
  const fps = useFingerprints(agents).data;
  const counts = useSessionCounts24h(agents).data;
  const stacks = useLatestStacks(agents).data;

  const openByAgent = useMemo(() => {
    const m: Record<string, number> = {};
    for (const a of alarms || []) if (a.status === "open") m[a.agent_id] = (m[a.agent_id] || 0) + 1;
    return m;
  }, [alarms]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (agents || []).filter((a) => !needle || a.name.toLowerCase().includes(needle));
  }, [agents, q]);

  const hrefs = rows.map((a) => `/agents/${a.id}`);
  useListKeys({
    hrefs,
    current: rows.findIndex((a) => a.id === selectedId),
    searchRef,
    extra: { n: () => router.push("/agents/new") },
  });

  return (
    <ListPane
      title="Agents"
      sub={org && agents ? `${agents.length} of ${org.max_agents} on the ${cap(org.plan)} plan` : "Loading agents…"}
      actions={<IconButton icon="plus" label="Add agent" href="/agents/new" />}
      search={
        <div className="srow">
          <SearchBox value={q} onChange={setQ} placeholder="Search agents" inputRef={searchRef} />
        </div>
      }
      keys={[
        { keys: "j k", label: "move" },
        { keys: "↵", label: "open" },
        { keys: "n", label: "new agent" },
      ]}
    >
      {agentsQ.error && !agents ? (
        <div style={{ padding: "12px 40px" }}>
          <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
        </div>
      ) : !agents ? (
        <SkeletonRows n={5} />
      ) : rows.length === 0 ? (
        <p className="lempty">{q ? "No agent matches that search." : "No agents yet."}</p>
      ) : (
        rows.map((a, i) => {
          const st = agentStatus(a, openByAgent[a.id] || 0, fps?.[a.id]);
          const isNew = a.id === createdId;
          const model = stacks?.[a.id]?.model_id;
          const n = counts?.[a.id]?.total;
          return (
            <Row
              key={a.id}
              href={hrefs[i]}
              selected={a.id === selectedId}
              dot={st.bad}
              title={a.name}
              right={isNew ? "New" : st.key === "healthy" ? undefined : st.label}
              sub={model || a.default_provider}
              mono={!!model}
              subRight={n != null ? `${int(n)} / 24 h` : undefined}
            />
          );
        })
      )}
    </ListPane>
  );
}
