"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { RadarChart } from "@/components/RadarChart";
import { Button, Detail, DetailHeader, Empty, ErrorNote, Facts, SkeletonRows, Split, Tabs } from "@/components/ui";
import { stability, useRules } from "@/lib/data";
import { fixed, plural } from "@/lib/format";
import { brokenRules, shiftedAxes, useBehaviourData } from "../shared";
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
      <Split
        aside={
          fp && fp.sample_count > 0 ? (
            <>
              <RadarChart latest={fp.radar_8_axis} baseline={fp.baseline_radar_8_axis} />
              <Facts
                title="At a glance"
                rows={[
                  ["Stability", fixed(stability(fp), 1)],
                  ["Axes outside the noise floor", String(shiftedAxes(fp).length)],
                  ["Sessions fingerprinted", String(fp.sample_count)],
                  ["Golden sessions", String(fp.golden_set_count)],
                  ["Rules", rules ? String(rules.length) : "…"],
                  ["Rules broken", String(brokenRules(fp))],
                  ["Default provider", agent?.default_provider],
                ]}
                foot="Stability is 100 minus the average change across the 8 axes, against this agent's own baseline."
              />
            </>
          ) : undefined
        }
      >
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
      </Split>
    </Detail>
  );
}
