"use client";

import { usePathname } from "next/navigation";
import { ListPane, Row } from "@/components/ui";
import { useOrg } from "@/lib/data";
import { useListKeys } from "@/lib/useListKeys";
import { SETTINGS } from "./shared";

const KEYS = [
  { keys: "j k", label: "move" },
  { keys: "↵", label: "open" },
];

export function SettingsList() {
  const pathname = usePathname();
  const org = useOrg();
  const current = SETTINGS.findIndex((s) => pathname === `/settings/${s.slug}` || pathname.startsWith(`/settings/${s.slug}/`));
  useListKeys({ hrefs: SETTINGS.map((s) => `/settings/${s.slug}`), current });

  return (
    <ListPane title="Settings" sub={org.data?.name || (org.error ? "Organisation unavailable" : "…")} keys={KEYS}>
      {SETTINGS.map((s, i) => (
        <Row key={s.slug} href={`/settings/${s.slug}`} selected={i === current} title={s.title} sub={s.sub} />
      ))}
    </ListPane>
  );
}
