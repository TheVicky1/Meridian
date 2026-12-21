"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty, Detail, ErrorNote } from "@/components/ui";
import { buildQs, useSessionList } from "./useSessionList";

/** Nothing selected: open the newest session, like an inbox. */
export default function SessionsIndex() {
  const router = useRouter();
  const list = useSessionList();
  const first = list.sessions?.[0];

  useEffect(() => {
    if (first) router.replace(`/sessions/${first.id}${list.qs}`, { scroll: false });
  }, [first, list.qs, router]);

  if (list.error && !list.sessions)
    return (
      <Detail>
        <ErrorNote error={list.error} onRetry={list.reload} />
      </Detail>
    );
  if (list.sessions && list.sessions.length === 0)
    return list.golden ? (
      <CenterEmpty
        text="No golden sessions yet. Golden sessions are the trusted runs an agent is compared against."
        action={<Button href={`/sessions${buildQs(list.agentId, false)}`}>Show all sessions</Button>}
      />
    ) : (
      <CenterEmpty
        text="No sessions recorded yet. Point an agent at Meridian and run it once."
        action={
          <Button variant="primary" icon="plus" href="/agents/new">
            Add agent
          </Button>
        }
      />
    );
  return <main className="dp" aria-busy="true" />;
}
