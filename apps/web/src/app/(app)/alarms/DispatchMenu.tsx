"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { usePopover, useToast } from "@/components/ui";
import { dispatchAlarm, listChannels } from "@/lib/api";
import type { AlarmRow } from "@/lib/data";
import { useQuery } from "@/lib/query";
import { useCanWrite, VIEWER_TIP } from "@/lib/role";
import { friendlyError } from "./alarmUtil";

/** "Dispatch ⌄": send the alarm to the agent's alert channels, or point to where they are set up. */
export function DispatchMenu({ alarm }: { alarm: AlarmRow }) {
  const { open, setOpen, ref } = usePopover();
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const canWrite = useCanWrite();
  const channelsQ = useQuery(open ? `channels:${alarm.agent_id}` : null, () =>
    listChannels(alarm.agent_id),
  );
  const channels = channelsQ.data?.filter((c) => c.enabled);

  const send = async () => {
    setPending(true);
    try {
      const res = await dispatchAlarm(alarm.agent_id, alarm.id);
      setOpen(false);
      if (res.dispatched_count === 0) {
        toast.show(
          `No alert channels for ${alarm.agent.name}. Add one in Settings → Notifications.`,
          { bad: true },
        );
        return;
      }
      const ok = res.deliveries.filter((d) => d.delivered).length;
      toast.show(
        `Sent to ${ok} of ${res.dispatched_count} ${res.dispatched_count === 1 ? "channel" : "channels"}`,
        {
          bad: ok < res.dispatched_count,
        },
      );
    } catch (e) {
      toast.show(friendlyError(e), { bad: true });
    } finally {
      setPending(false);
    }
  };

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        type="button"
        className="btn g"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen(!open)}
      >
        Dispatch
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div
          className="menu"
          role="menu"
          style={{ right: 0, top: 44, width: 280 }}
        >
          {channelsQ.error ? (
            <p className="fog s13" style={{ margin: 0, padding: "8px 10px" }}>
              {friendlyError(channelsQ.error)}
            </p>
          ) : !channels ? (
            <p className="fog s13" style={{ margin: 0, padding: "8px 10px" }}>
              Checking alert channels…
            </p>
          ) : channels.length === 0 ? (
            <p className="fog s13" style={{ margin: 0, padding: "8px 10px" }}>
              {alarm.agent.name} has no alert channels yet.
            </p>
          ) : (
            <button
              type="button"
              className="mi"
              role="menuitem"
              disabled={pending || !canWrite}
              title={canWrite ? undefined : VIEWER_TIP}
              onClick={send}
            >
              <span>
                {pending
                  ? "Sending…"
                  : `Send to ${channels.length} ${channels.length === 1 ? "channel" : "channels"}`}
              </span>
              <span className="fog s13">
                {Array.from(new Set(channels.map((c) => c.channel_type))).join(
                  ", ",
                )}
              </span>
            </button>
          )}
          <div className="hr" />
          <Link
            className="mi"
            role="menuitem"
            href="/settings/notifications"
            onClick={() => setOpen(false)}
          >
            <span>
              {channels?.length === 0
                ? "Set one up in Settings"
                : "Alert channels"}
            </span>
            <Icon name="right" size={16} />
          </Link>
        </div>
      )}
    </div>
  );
}
