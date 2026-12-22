"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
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

  // Which ?from replay failed to load, so the failure is shown instead of silently dropped.
  const [fromError, setFromError] = useState<{ from: string; error: Error } | null>(null);

  useEffect(() => {
    if (from) {
      let live = true;
      getReplay(from)
        .then((r) => live && router.replace(`/protect/certificates/${r.agent_id}?from=${encodeURIComponent(from)}`, { scroll: false }))
        .catch((e: Error) => live && setFromError({ from, error: e }));
      return () => {
        live = false;
      };
    }
    if (rows.length) router.replace(`/protect/certificates/${rows[0].agent.id}`, { scroll: false });
  }, [from, rows, router]);

  if (from && fromError?.from === from)
    return (
      <CenterEmpty
        text={`Couldn't load replay ${from.slice(0, 8)} to prefill the certificate: ${fromError.error.message}`}
        action={<Button href="/protect/certificates">All certificates</Button>}
      />
    );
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
