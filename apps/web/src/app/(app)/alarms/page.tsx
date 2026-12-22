"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Button, CenterEmpty, ErrorNote } from "@/components/ui";
import { useAgents, useAllAlarms } from "@/lib/data";
import { plural } from "@/lib/format";

/** /alarms opens the newest open alarm. Dispatched alerts link here as /alarms?alarm_id=… */
export default function AlarmsIndex() {
  const router = useRouter();
  const agentsQ = useAgents();
  const alarmsQ = useAllAlarms(agentsQ.data);
  const alarms = alarmsQ.data;

  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get("alarm_id");
    if (linked) {
      router.replace(`/alarms/${linked}`);
      return;
    }
    const first = alarms?.find((a) => a.status === "open");
    if (first) router.replace(`/alarms/${first.id}`);
  }, [alarms, router]);

  const error = agentsQ.error || alarmsQ.error;
  if (error)
    return (
      <main className="dp">
        <ErrorNote error={error} onRetry={() => alarmsQ.reload()} />
      </main>
    );
  if (!alarms || alarms.some((a) => a.status === "open"))
    return <main className="dp" />;
  const watching = `Meridian is watching ${plural(agentsQ.data?.length ?? 0, "agent")}.`;
  return (
    <CenterEmpty
      text={
        alarms.length ? `No open alarms. ${watching}` : `No alarms. ${watching}`
      }
      action={<Button href="/alarms/monitors">See monitors</Button>}
    />
  );
}
