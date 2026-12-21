"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty } from "@/components/ui";
import { useAgents } from "@/lib/data";

/** Opens the first tripped breaker, else the first agent. */
export default function ProtectIndex() {
  const router = useRouter();
  const { data: agents, error } = useAgents();

  useEffect(() => {
    if (!agents?.length) return;
    const first = agents.find((a) => a.circuit_breaker_state === "TRIPPED") || agents[0];
    router.replace(`/protect/${first.id}`, { scroll: false });
  }, [agents, router]);

  if (error) return <CenterEmpty text={error.message} />;
  if (agents && agents.length === 0)
    return <CenterEmpty text="No agents yet. Add one to set up a circuit breaker." action={<Button variant="primary" href="/agents/new">Add agent</Button>} />;
  return <main className="dp" />;
}
