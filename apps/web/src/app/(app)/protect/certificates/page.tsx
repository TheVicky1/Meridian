"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo } from "react";
import { Button, CenterEmpty } from "@/components/ui";
import { getReplay } from "@/lib/api";
import { useAgents, useCertificates } from "@/lib/data";
import { certRows } from "../shared";

/**
 * Opens the newest certificate. With ?from=<replayId> it jumps to that replay's agent and
 * opens the issue form prefilled from the replay.
 */
export default function CertificatesIndex() {
  return (
    <Suspense fallback={<main className="dp" />}>
      <Index />
    </Suspense>
  );
}

function Index() {
  const router = useRouter();
  const from = useSearchParams().get("from");
  const agentsQ = useAgents();
  const certsQ = useCertificates(agentsQ.data);
  const rows = useMemo(() => certRows(agentsQ.data, certsQ.data), [agentsQ.data, certsQ.data]);

  useEffect(() => {
    if (from) {
      getReplay(from)
        .then((r) => router.replace(`/protect/certificates/${r.agent_id}?from=${encodeURIComponent(from)}`, { scroll: false }))
        .catch(() => router.replace("/protect/certificates", { scroll: false }));
      return;
    }
    if (rows.length) router.replace(`/protect/certificates/${rows[0].agent.id}`, { scroll: false });
  }, [from, rows, router]);

  const error = agentsQ.error || certsQ.error;
  if (error) return <CenterEmpty text={error.message} />;
  const firstAgent = agentsQ.data?.[0];
  if (!from && certsQ.data && rows.length === 0)
    return (
      <CenterEmpty
        text="No migration certificates yet. Issue one to record that a new model is safe to switch to."
        action={
          firstAgent ? (
            <Button variant="primary" href={`/protect/certificates/${firstAgent.id}?issue=1`}>
              Issue certificate
            </Button>
          ) : undefined
        }
      />
    );
  return <main className="dp" />;
}
