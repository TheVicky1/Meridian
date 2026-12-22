"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import {
  Button,
  ErrorNote,
  ListPane,
  Row,
  SkeletonRows,
  Tabs,
} from "@/components/ui";
import { replayStatusLabel } from "@/lib/data";
import { shortId, shortTime } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";
import { isFailed, replayTitle, useReplayRows } from "./replayUtil";

export function ReplayList() {
  const router = useRouter();
  const pathname = usePathname();
  const { id } = useParams<{ id?: string }>();
  const onAttack = pathname.startsWith("/replay/attack");
  const { agentsQ, q, rows } = useReplayRows();

  const attacks = rows?.filter((r) => r.mode === "attack_splice");
  const shown = onAttack ? attacks : rows;
  const base = onAttack ? "/replay/attack" : "/replay";
  const hrefs = (shown || []).map((r) => `${base}/${r.id}`);
  const newHref = onAttack ? "/replay/new?mode=attack_splice" : "/replay/new";

  useListKeys({
    hrefs,
    current: (shown || []).findIndex((r) => r.id === id),
    extra: { n: () => router.push(newHref) },
  });

  const error = agentsQ.error || q.error;

  return (
    <ListPane
      title="Replay"
      sub="Rerun recorded sessions on another model"
      actions={
        <Button size="sm" icon="plus" href={newHref}>
          New replay
        </Button>
      }
      tabs={
        <Tabs
          active={onAttack ? "attack" : "replays"}
          items={[
            {
              key: "replays",
              label: "Replays",
              count: rows?.length,
              href: "/replay",
            },
            {
              key: "attack",
              label: "Attack lab",
              count: attacks?.length,
              href: "/replay/attack",
            },
          ]}
        />
      }
      keys={[
        { keys: "j k", label: "move" },
        { keys: "↵", label: "open" },
        { keys: "n", label: onAttack ? "new attack test" : "new replay" },
      ]}
    >
      {error ? (
        <div style={{ padding: "8px 40px" }}>
          <ErrorNote error={error} onRetry={() => q.reload()} />
        </div>
      ) : !shown ? (
        <SkeletonRows n={5} />
      ) : shown.length === 0 ? (
        <p className="lempty">
          {onAttack ? "No attack tests yet." : "No replays yet."}
        </p>
      ) : (
        shown.map((r) => {
          const failed = isFailed(r.status);
          return (
            <Row
              key={r.id}
              href={`${base}/${r.id}`}
              selected={r.id === id}
              dot={failed}
              title={replayTitle(r, r.agent)}
              right={shortTime(r.created_at)}
              mono
              sub={`${shortId(r.id)} · ${r.mode} · k${r.repeat_n}`}
              subRight={
                failed ? (
                  <span style={{ color: "var(--paper)" }}>Failed</span>
                ) : (
                  replayStatusLabel(r.status)
                )
              }
            />
          );
        })
      )}
    </ListPane>
  );
}
