"use client";

import { useParams, usePathname } from "next/navigation";
import { useMemo } from "react";
import { ErrorNote, ListPane, Row, SkeletonRows, Tabs } from "@/components/ui";
import { useAgents, useCertificates } from "@/lib/data";
import { shortTime } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";
import { breakerLabel, certRows } from "./shared";

const KEYS = [
  { keys: "j k", label: "move" },
  { keys: "↵", label: "open" },
];

export function ProtectList() {
  const pathname = usePathname();
  const params = useParams<{ agentId?: string }>();
  const onCerts = pathname.startsWith("/protect/certificates");
  const selected = params.agentId;

  const agentsQ = useAgents();
  const agents = agentsQ.data;
  const certsQ = useCertificates(agents);
  const certs = useMemo(() => certRows(agents, certsQ.data), [agents, certsQ.data]);

  const hrefs = onCerts
    ? certs.map((c) => `/protect/certificates/${c.agent.id}`)
    : (agents || []).map((a) => `/protect/${a.id}`);
  const ids = onCerts ? certs.map((c) => c.agent.id) : (agents || []).map((a) => a.id);
  useListKeys({ hrefs, current: selected ? ids.indexOf(selected) : -1 });

  const error = onCerts ? agentsQ.error || certsQ.error : agentsQ.error;
  const loading = onCerts ? !agents || certsQ.loading : !agents;

  return (
    <ListPane
      title="Protect"
      sub="Fail over safely, and prove a migration is safe"
      tabs={
        <Tabs
          active={onCerts ? "certs" : "breakers"}
          items={[
            { key: "breakers", label: "Breakers", count: agents?.length, href: "/protect" },
            { key: "certs", label: "Certificates", count: certsQ.data ? certs.length : undefined, href: "/protect/certificates" },
          ]}
        />
      }
      keys={KEYS}
    >
      {error ? (
        <div className="lempty">
          <ErrorNote error={error} onRetry={() => (agentsQ.error ? agentsQ.reload() : certsQ.reload())} />
        </div>
      ) : loading ? (
        <SkeletonRows n={5} />
      ) : onCerts ? (
        certs.length === 0 ? (
          <p className="lempty">No certificates yet. Issue one after a replay.</p>
        ) : (
          certs.map(({ agent, cert }) => (
            <Row
              key={agent.id}
              href={`/protect/certificates/${agent.id}`}
              selected={agent.id === selected}
              title={`${cert.source_model} → ${cert.target_model}`}
              right={shortTime(cert.issued_at)}
              sub={agent.name}
              subRight={cert.verdict === "GO" ? "Go" : "No go"}
            />
          ))
        )
      ) : agents && agents.length === 0 ? (
        <p className="lempty">No agents yet. Add one from Home.</p>
      ) : (
        (agents || []).map((a) => (
          <Row
            key={a.id}
            href={`/protect/${a.id}`}
            selected={a.id === selected}
            dot={a.circuit_breaker_state === "TRIPPED"}
            title={a.name}
            right={<span style={a.circuit_breaker_state === "TRIPPED" ? { color: "var(--paper)" } : undefined}>{breakerLabel(a)}</span>}
            sub={
              a.fallback_route ? (
                <>
                  fallback <span className="mono">{a.fallback_route}</span>
                </>
              ) : (
                "No fallback route"
              )
            }
            subRight={`canary ${a.canary_rollout_pct}%`}
          />
        ))
      )}
    </ListPane>
  );
}
