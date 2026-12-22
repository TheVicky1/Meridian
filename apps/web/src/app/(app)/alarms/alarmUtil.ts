"use client";

import { useCallback, useState } from "react";
import { useToast } from "@/components/ui";
import { useCanWrite, VIEWER_TIP } from "@/lib/role";
import { ApiError, setAlarmStatus, type Alarm } from "@/lib/api";
import type { AlarmRow } from "@/lib/data";
import { cap, shortId } from "@/lib/format";
import { invalidate } from "@/lib/query";

export const STATUS_LABEL: Record<Alarm["status"], string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  resolved: "Resolved",
};

const STATUS_VERB: Record<Alarm["status"], string> = {
  open: "reopened",
  acknowledged: "acknowledged",
  resolved: "resolved",
};

export const severityLabel = (s: string) => cap(s);

/** The API's plan/budget errors come back as bare codes; say what they mean. */
const CODE_TEXT: Record<string, string> = {
  enterprise_required: "Attack splice needs an Enterprise plan.",
  plan_upgrade_required: "This needs a Pro or Enterprise plan.",
  replay_requires_paid_plan: "Replays need a Pro or Enterprise plan.",
  monthly_replay_limit_exceeded: "This month's replay limit is used up.",
  daily_canary_budget_exceeded:
    "Today's canary budget for this agent is used up.",
  daily_spend_cap_exceeded: "Today's spend budget for this agent is used up.",
};

export function friendlyError(e: unknown): string {
  if (e instanceof ApiError) return (e.code && CODE_TEXT[e.code]) || e.message;
  return e instanceof Error ? e.message : String(e);
}

/** Change an alarm's status, with a toast that can undo back to the previous status. */
export function useAlarmStatus() {
  const toast = useToast();
  const canWrite = useCanWrite();
  const [pending, setPending] = useState(false);

  const change = useCallback(
    async (
      alarm: Pick<AlarmRow, "id" | "agent_id" | "status">,
      next: Alarm["status"],
    ) => {
      const prev = alarm.status;
      if (prev === next) return;
      if (!canWrite) {
        toast.show(VIEWER_TIP, { bad: true });
        return;
      }
      const id = shortId(alarm.id);
      setPending(true);
      try {
        await setAlarmStatus(alarm.agent_id, alarm.id, next);
        invalidate("alarms:");
        toast.show(`${id} ${STATUS_VERB[next]}`, {
          undo: async () => {
            try {
              await setAlarmStatus(alarm.agent_id, alarm.id, prev);
              invalidate("alarms:");
              toast.show(`${id} is ${STATUS_LABEL[prev].toLowerCase()} again`);
            } catch (e) {
              toast.show(friendlyError(e), { bad: true });
            }
          },
        });
      } catch (e) {
        toast.show(friendlyError(e), { bad: true });
      } finally {
        setPending(false);
      }
    },
    [toast, canWrite],
  );

  return { change, pending };
}
