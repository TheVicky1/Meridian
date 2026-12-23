"use client";

import Link from "next/link";
import { Icon } from "@/components/icons";
import { Detail, DetailHeader } from "@/components/ui";
import type { Role } from "@/lib/api";
import { useRole } from "../shared";

// Mirrors require_roles() in the API: every change needs Engineer or Security Admin.
const ROLE_ROWS: { role: Role; can: string }[] = [
  { role: "Viewer", can: "Read everything. Every change is refused." },
  { role: "Engineer", can: "Read and change: breakers, certificates, replays, rules, alarms, keys, channels." },
  { role: "Security Admin", can: "The same as Engineer today. Meant for whoever owns keys and SSO." },
];

export default function MembersSettings() {
  const role = useRole();
  return (
    <Detail>
      <DetailHeader crumb="Settings" title="Members & roles" meta={<span>Three roles decide who can change what.</span>} />
      <div className="note" style={{ marginTop: 32, maxWidth: "var(--block)" }}>
        <Icon name="info" size={16} />
        <span>
          <b>There is no member list yet.</b> You are signed in as {role}. Switch roles from the account menu at the bottom of the
          rail; once{" "}
          <Link href="/settings/general" style={{ color: "var(--paper)", textDecoration: "underline", textUnderlineOffset: 3 }}>
            single sign-on
          </Link>{" "}
          is set up, your identity provider assigns them.
        </span>
      </div>
      <table className="tbl" style={{ marginTop: 32, maxWidth: "var(--block)" }}>
        <thead>
          <tr>
            <th style={{ width: 200 }}>Role</th>
            <th>Can do</th>
          </tr>
        </thead>
        <tbody>
          {ROLE_ROWS.map((r) => (
            <tr key={r.role}>
              <td>
                {r.role}
                {r.role === role && <span className="fog s13"> · you</span>}
              </td>
              <td className="fog" style={{ whiteSpace: "normal" }}>
                {r.can}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Detail>
  );
}
