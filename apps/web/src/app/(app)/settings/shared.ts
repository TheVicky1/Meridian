"use client";

export { useRole } from "@/lib/role";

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
