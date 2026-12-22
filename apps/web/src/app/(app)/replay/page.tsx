"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty, ErrorNote } from "@/components/ui";
import { useReplayRows } from "./replayUtil";

/** /replay opens the newest replay. */
export default function ReplayIndex() {
  const router = useRouter();
  const { agentsQ, q, rows } = useReplayRows();
  const newest = rows?.[0];

  useEffect(() => {
    if (newest) router.replace(`/replay/${newest.id}`);
  }, [newest, router]);

  const error = agentsQ.error || q.error;
  if (error)
    return (
      <main className="dp">
        <ErrorNote error={error} onRetry={() => q.reload()} />
      </main>
    );
  if (!rows || newest) return <main className="dp" />;
  return (
    <CenterEmpty
      text="No replays yet. Rerun recorded sessions on another model to see what would change."
      action={
        <Button variant="primary" icon="plus" href="/replay/new">
          New replay
        </Button>
      }
    />
  );
}
