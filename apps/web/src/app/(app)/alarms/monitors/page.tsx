"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty, ErrorNote } from "@/components/ui";
import { useAgents } from "@/lib/data";

/** /alarms/monitors opens the first agent's canary. */
export default function MonitorsIndex() {
  const router = useRouter();
  const agentsQ = useAgents();
  const first = agentsQ.data?.[0];

  useEffect(() => {
    if (first) router.replace(`/alarms/monitors/${first.id}`);
  }, [first, router]);

  if (agentsQ.error)
    return (
      <main className="dp">
        <ErrorNote error={agentsQ.error} onRetry={() => agentsQ.reload()} />
      </main>
    );
  if (!agentsQ.data || first) return <main className="dp" />;
  return (
    <CenterEmpty
      text="No agents yet, so nothing to monitor."
      action={<Button href="/agents/new">Add agent</Button>}
    />
  );
}
