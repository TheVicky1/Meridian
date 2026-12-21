"use client";

import { useSyncExternalStore } from "react";
import { getRole, type Role } from "@/lib/api";

/**
 * The role lives in localStorage and the account menu changes it without an event, so
 * re-read it after any click (the menu item is a click) and on cross-tab storage changes.
 */
function subscribe(cb: () => void) {
  document.addEventListener("click", cb);
  window.addEventListener("storage", cb);
  return () => {
    document.removeEventListener("click", cb);
    window.removeEventListener("storage", cb);
  };
}

export function useRole(): Role {
  return useSyncExternalStore<Role>(subscribe, getRole, () => "Engineer");
}

/** 400/402/422 are about what the user typed or their plan; show those next to the form. */
export function isInputError(e: unknown): boolean {
  const status = (e as { status?: number }).status;
  return status === 400 || status === 402 || status === 422;
}

export const SETTINGS = [
  { slug: "general", title: "General", sub: "Organisation name, plan, data retention" },
  { slug: "members", title: "Members & roles", sub: "Engineer, Security Admin, Viewer" },
  { slug: "keys", title: "Provider keys", sub: "Your own keys, stored encrypted" },
  { slug: "notifications", title: "Notifications", sub: "Slack, PagerDuty and webhooks" },
  { slug: "plan", title: "Plan & usage", sub: "Plan, limits and billing" },
  { slug: "audit", title: "Audit log", sub: "Every change, who made it, when" },
] as const;
