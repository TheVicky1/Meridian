"use client";

import { useMemo, useState } from "react";
import { Button, Detail, DetailHeader, ErrorNote, SearchBox, SkeletonRows } from "@/components/ui";
import { listAuditLogs, type AuditEntry } from "@/lib/api";
import { useOrg } from "@/lib/data";
import { longTime, shortId, shortTime } from "@/lib/format";
import { useQuery } from "@/lib/query";

function download(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const csvCell = (v: unknown) => {
  const s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function toCsv(rows: AuditEntry[]): string {
  const cols: (keyof AuditEntry)[] = ["created_at", "actor_id", "action", "target_id", "id", "metadata"];
  return [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}

export default function AuditSettings() {
  const org = useOrg();
  const orgId = org.data?.org_id;
  const q = useQuery(orgId ? `audit:${orgId}` : null, () => listAuditLogs(orgId!), { refreshMs: 30_000 });
  const [filter, setFilter] = useState("");

  const rows = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return [...(q.data || [])]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .filter((r) => !f || [r.action, r.actor_id, r.target_id || ""].some((s) => s.toLowerCase().includes(f)));
  }, [q.data, filter]);

  const stamp = new Date().toISOString().slice(0, 10);
  const error = org.error || q.error;
  return (
    <Detail>
      <DetailHeader
        crumb="Settings"
        title="Audit log"
        meta={<span>The latest 100 changes in your organisation, newest first. Entries can&apos;t be edited.</span>}
        actions={
          <>
            <Button icon="download" disabled={!rows.length} onClick={() => download(`meridian-audit-${stamp}.csv`, "text/csv", toCsv(rows))}>
              Export CSV
            </Button>
            <Button icon="download" disabled={!rows.length} onClick={() => download(`meridian-audit-${stamp}.json`, "application/json", JSON.stringify(rows, null, 2))}>
              Export JSON
            </Button>
          </>
        }
      />
      <div style={{ marginTop: 32, maxWidth: 360, display: "flex" }}>
        <SearchBox value={filter} onChange={setFilter} placeholder="Filter by action, actor or target" />
      </div>
      {error ? (
        <div style={{ marginTop: 24 }}>
          <ErrorNote error={error} onRetry={() => (org.error ? org.reload() : q.reload())} />
        </div>
      ) : !q.data ? (
        <SkeletonRows n={5} />
      ) : rows.length === 0 ? (
        <p className="fog" style={{ marginTop: 24 }}>
          {filter ? "Nothing matches that filter." : "No changes recorded yet."}
        </p>
      ) : (
        <table className="tbl" style={{ marginTop: 16 }}>
          <thead>
            <tr>
              <th style={{ width: 96 }}>When</th>
              <th>Actor</th>
              <th>Action</th>
              <th style={{ width: 120 }}>Target</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="fog tn" title={longTime(r.created_at)}>
                  {shortTime(r.created_at)}
                </td>
                <td>{r.actor_id}</td>
                <td>
                  <span className="mono">{r.action}</span>
                </td>
                <td>
                  <span className="mono fog" title={r.target_id || undefined}>
                    {r.target_id ? shortId(r.target_id) : "—"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Detail>
  );
}
