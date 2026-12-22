"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  Button,
  CenterEmpty,
  Detail,
  DetailHeader,
  ErrorNote,
  Nums,
  SectionHead,
  Sep,
  SkeletonRows,
  Status,
  useToast,
  WriteButton,
} from "@/components/ui";
import { runCanary, type Agent } from "@/lib/api";
import { useAgents } from "@/lib/data";
import { int, usd } from "@/lib/format";
import { friendlyError, severityLabel } from "../../alarmUtil";
import {
  day,
  isPast,
  slugModel,
  useRetirements,
  type Retirement,
} from "../../monitorData";

function CanaryDetail({
  agent,
  retirements,
  retError,
  onRetry,
}: {
  agent: Agent;
  retirements: Retirement[] | undefined;
  retError?: Error;
  onRetry: () => void;
}) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const [left, setLeft] = useState<number | null>(null);
  const mine = (retirements || [])
    .map((r) => ({
      r,
      sessions: r.agents.find((a) => a.agent.id === agent.id)?.sessions ?? 0,
    }))
    .filter((x) => x.sessions > 0);

  const run = async () => {
    setPending(true);
    try {
      const res = await runCanary(agent.id);
      setLeft(res.remaining_daily_budget_usd);
      toast.show(
        `Canary queued. ${usd(res.remaining_daily_budget_usd, 2)} left in today’s budget.`,
      );
    } catch (e) {
      toast.show(friendlyError(e), { bad: true });
    } finally {
      setPending(false);
    }
  };

  return (
    <Detail>
      <DetailHeader
        crumb="Monitor"
        title={`Canary · ${agent.name}`}
        meta={
          <>
            {agent.default_provider}
            <Sep />
            budget {usd(agent.max_daily_canary_spend_usd, 2)} a day
          </>
        }
        actions={
          <WriteButton variant="primary" disabled={pending} onClick={run}>
            {pending ? "Starting…" : "Run canary now"}
          </WriteButton>
        }
      />
      <Nums
        items={[
          {
            label: "Daily budget",
            value: usd(agent.max_daily_canary_spend_usd, 2),
          },
          ...(left != null
            ? [{ label: "Left today", value: usd(left, 2) }]
            : []),
          {
            label: "Retiring models in use",
            value: retirements ? mine.length : "—",
          },
        ]}
      />
      <p className="fog s13" style={{ margin: "12px 0 0", maxWidth: 720 }}>
        A canary runs a small fixed workload against the model, so drift shows
        up even when real traffic is quiet. Each run is paid from this daily
        budget.
      </p>

      <SectionHead
        title="Model retirements"
        count={retirements ? mine.length : undefined}
      />
      <p className="cap">
        Models this agent still records sessions on that the provider is
        retiring.
      </p>
      {retError ? (
        <ErrorNote error={retError} onRetry={onRetry} />
      ) : !retirements ? (
        <SkeletonRows n={2} />
      ) : mine.length === 0 ? (
        <p className="fog" style={{ margin: 0 }}>
          None of {agent.name}’s sessions use a retiring model.
        </p>
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Model</th>
              <th>Retires</th>
              <th>Replacement</th>
              <th className="r">Sessions</th>
              <th className="pl">Status</th>
            </tr>
          </thead>
          <tbody>
            {mine.map(({ r, sessions }) => (
              <tr key={r.model_id}>
                <td className="mono">{r.model_id}</td>
                <td>{day(r.retirement_date)}</td>
                <td className="mono fog">{r.recommended_replacement}</td>
                <td className="r">{int(sessions)}</td>
                <td className="pl">
                  <Status
                    label={
                      isPast(r.retirement_date)
                        ? "Retired"
                        : severityLabel(r.severity)
                    }
                    bad={isPast(r.retirement_date)}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Detail>
  );
}

function RetirementDetail({ r }: { r: Retirement }) {
  const past = isPast(r.retirement_date);
  const first = r.agents[0]?.agent;
  const target = `${r.provider}/${r.recommended_replacement}`;
  return (
    <Detail>
      <DetailHeader
        crumb="Model retirement"
        title={`${r.model_id} ${past ? "retired" : "retires"} ${day(r.retirement_date)}`}
        meta={
          <>
            {r.provider}
            <Sep />
            {severityLabel(r.severity)}
            <Sep />
            replace with{" "}
            <span className="mono" style={{ marginLeft: 6 }}>
              {r.recommended_replacement}
            </span>
          </>
        }
        actions={
          first && (
            <Button
              variant="primary"
              href={`/replay/new?agent=${first.id}&model=${encodeURIComponent(target)}`}
            >
              Test {r.recommended_replacement}
            </Button>
          )
        }
      />
      <Nums
        items={[
          { label: "Agents affected", value: r.agents.length },
          { label: "Sessions on this model", value: int(r.sessions) },
        ]}
      />
      <p className="fog s13" style={{ margin: "12px 0 0", maxWidth: 720 }}>
        {past ? "The provider has retired this model. " : ""}Replay recorded
        sessions on {r.recommended_replacement} to check the agent still behaves
        the same before you switch.
      </p>

      <SectionHead title="Affected agents" count={r.agents.length} />
      <table className="tbl" style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>Agent</th>
            <th className="r">Sessions on {r.model_id}</th>
            <th className="pl" />
          </tr>
        </thead>
        <tbody>
          {r.agents.map(({ agent, sessions }) => (
            <tr key={agent.id}>
              <td>{agent.name}</td>
              <td className="r">{int(sessions)}</td>
              <td className="pl" style={{ textAlign: "right" }}>
                <Link
                  className="fog"
                  href={`/replay/new?agent=${agent.id}&model=${encodeURIComponent(target)}`}
                >
                  New replay
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Detail>
  );
}

export default function MonitorPage() {
  const { agentId } = useParams<{ agentId: string }>();
  const agentsQ = useAgents();
  const retQ = useRetirements(agentsQ.data);
  const model = slugModel(agentId);

  if (agentsQ.error)
    return (
      <Detail>
        <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
      </Detail>
    );
  if (model && retQ.error && !retQ.data)
    return (
      <Detail>
        <ErrorNote error={retQ.error} onRetry={() => void retQ.reload()} />
      </Detail>
    );
  if (!agentsQ.data || (model && !retQ.data))
    return (
      <Detail>
        <SkeletonRows n={3} />
      </Detail>
    );

  if (model) {
    const r = retQ.data?.find((x) => x.model_id === model);
    if (!r)
      return (
        <CenterEmpty
          text="No agent uses this model any more."
          action={<Button href="/alarms/monitors">All monitors</Button>}
        />
      );
    return <RetirementDetail r={r} />;
  }
  const agent = agentsQ.data.find((a) => a.id === agentId);
  if (!agent)
    return (
      <CenterEmpty
        text="This agent doesn’t exist any more."
        action={<Button href="/alarms/monitors">All monitors</Button>}
      />
    );
  return (
    <CanaryDetail
      key={agent.id}
      agent={agent}
      retirements={retQ.data}
      retError={retQ.error}
      onRetry={() => void retQ.reload()}
    />
  );
}
