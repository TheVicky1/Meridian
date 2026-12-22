"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty, Detail, ErrorNote } from "@/components/ui";
import { useAgents } from "@/lib/data";

/** Nothing selected: open the first agent. */
export default function BehaviourIndex() {
  const router = useRouter();
  const agentsQ = useAgents();
  const first = agentsQ.data?.[0];

  useEffect(() => {
    if (first) router.replace(`/behaviour/${first.id}`, { scroll: false });
  }, [first, router]);

  if (agentsQ.error && !agentsQ.data)
    return (
      <Detail>
        <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
      </Detail>
    );
  if (agentsQ.data && agentsQ.data.length === 0)
    return (
      <CenterEmpty
        text="No agents yet. Add one to start learning how it behaves."
        action={
          <Button variant="primary" icon="plus" href="/agents/new">
            Add agent
          </Button>
        }
      />
    );
  return <main className="dp" aria-busy="true" />;
}
