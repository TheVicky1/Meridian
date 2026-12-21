"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { ErrorNote, ListPane, Row, SearchBox, SkeletonRows } from "@/components/ui";
import type { Fingerprint } from "@/lib/api";
import { stability } from "@/lib/data";
import { fixed, plural } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";
import { brokenRules, shiftedAxes, useBehaviourData } from "./shared";

function summary(fp: Fingerprint | null | undefined): string {
  if (fp === undefined) return "";
  if (!fp || fp.sample_count === 0) return "No sessions yet";
  const shifted = shiftedAxes(fp).length;
  if (shifted) return `${shifted} ${shifted === 1 ? "axis" : "axes"} shifted`;
  const broken = brokenRules(fp);
  if (broken) return `${plural(broken, "rule")} broken`;
  return "Within noise floor";
}

export function BehaviourList() {
  const router = useRouter();
  const params = useParams<{ agentId?: string }>();
  const tab = useSearchParams().get("tab") === "rules" ? "rules" : "fingerprint";
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const { agentsQ, agents, fps, openByAgent } = useBehaviourData();

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (agents || []).filter((a) => !needle || a.name.toLowerCase().includes(needle));
  }, [agents, q]);

  const suffix = tab === "rules" ? "?tab=rules" : "";
  const hrefs = rows.map((a) => `/behaviour/${a.id}${suffix}`);
  useListKeys({
    hrefs,
    current: rows.findIndex((a) => a.id === params.agentId),
    searchRef,
    extra: {
      r: () => {
        if (params.agentId) router.replace(`/behaviour/${params.agentId}${tab === "rules" ? "" : "?tab=rules"}`, { scroll: false });
      },
    },
  });

  return (
    <ListPane
      title="Behaviour"
      sub="How each agent works, against its own baseline"
      search={
        <div className="srow">
          <SearchBox value={q} onChange={setQ} placeholder="Search agents" inputRef={searchRef} />
        </div>
      }
      keys={[
        { keys: "j k", label: "move" },
        { keys: "↵", label: "open" },
        { keys: "r", label: "rules" },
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
          const fp = fps ? fps[a.id] : undefined;
          const score = stability(fp);
          const bad = (openByAgent[a.id] || 0) > 0 || (fp?.rule_violations.total_violations || 0) > 0;
          return (
            <Row
              key={a.id}
              href={hrefs[i]}
              selected={a.id === params.agentId}
              dot={bad}
              title={a.name}
              right={score == null ? "—" : fixed(score, 1)}
              sub={summary(fp)}
            />
          );
        })
      )}
    </ListPane>
  );
}
