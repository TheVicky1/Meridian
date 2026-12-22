"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Button, Detail, DetailHeader, Empty, ErrorNote, SkeletonRows, Tabs } from "@/components/ui";
import { useRules } from "@/lib/data";
import { plural } from "@/lib/format";
import { useBehaviourData } from "../shared";
import { FingerprintTab } from "./FingerprintTab";
import { RulesTab } from "./RulesTab";

export default function BehaviourDetail() {
  const { agentId } = useParams<{ agentId: string }>();
  const router = useRouter();
  const tab = useSearchParams().get("tab") === "rules" ? "rules" : "fingerprint";
  const { agentsQ, agents, fpsQ, fps } = useBehaviourData();
  const rules = useRules(agentId).data;

  const agent = agents?.find((a) => a.id === agentId);
  const fp = fps ? fps[agentId] : undefined;

  if (agentsQ.error && !agents)
    return (
      <Detail>
        <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
      </Detail>
    );
  if (agents && !agent)
    return (
      <Detail>
        <Empty text="This agent doesn't exist, or it was removed." action={<Button href="/behaviour">All agents</Button>} />
      </Detail>
    );

  const meta = fp
    ? `${plural(fp.sample_count, "fingerprinted session")}, compared with ${plural(fp.golden_set_count, "golden session")}`
    : fps
      ? "No fingerprint yet"
      : "…";

  return (
    <Detail>
      <DetailHeader crumb="Behaviour" title={agent ? agent.name : "…"} meta={meta} />
      <div className="dtabs">
        <Tabs
          items={[
            { key: "fingerprint", label: "Fingerprint" },
            { key: "rules", label: "Rules", count: rules?.length },
          ]}
          active={tab}
          onChange={(k) => router.replace(`/behaviour/${agentId}${k === "rules" ? "?tab=rules" : ""}`, { scroll: false })}
        />
      </div>
      {tab === "rules" ? (
        <RulesTab key={agentId} agentId={agentId} fp={fp} />
      ) : fpsQ.error && !fps ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={fpsQ.error} onRetry={() => fpsQ.reload()} />
        </div>
      ) : fp === undefined ? (
        <div style={{ marginTop: 24 }}>
          <SkeletonRows n={4} />
        </div>
      ) : !fp || fp.sample_count === 0 ? (
        <div style={{ marginTop: 32 }}>
          <Empty text="No sessions fingerprinted yet. Run the agent once to see how it behaves." action={<Button href={`/sessions?agent=${agentId}`}>Sessions</Button>} />
        </div>
      ) : (
        <FingerprintTab fp={fp} />
      )}
    </Detail>
  );
}
