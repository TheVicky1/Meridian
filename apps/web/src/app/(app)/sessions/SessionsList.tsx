"use client";

import { useParams, usePathname, useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { ErrorNote, ListPane, Row, SearchBox, SkeletonRows, usePopover } from "@/components/ui";
import type { Agent } from "@/lib/api";
import { sessionTitle, type SessionRow } from "@/lib/data";
import { int, plural, seconds, shortTime } from "@/lib/format";
import { useListKeys } from "@/lib/useListKeys";
import { buildQs, useSessionList } from "./useSessionList";

/**
 * The proxy stores one row per LLM call, all sharing the run's X-Meridian-Session-Id. Number
 * the calls of a run ("call 2 of 3") so repeated ids read as one run, not duplicates.
 */
function callLabels(rows: SessionRow[]): Map<string, string> {
  const byRun = new Map<string, SessionRow[]>();
  for (const r of rows) {
    if (!r.external_session_id) continue;
    const key = `${r.agent_id}:${r.external_session_id}`;
    byRun.set(key, [...(byRun.get(key) || []), r]);
  }
  const out = new Map<string, string>();
  for (const calls of byRun.values()) {
    if (calls.length < 2) continue;
    const ordered = [...calls].sort((a, b) => (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id));
    ordered.forEach((c, i) => out.set(c.id, `call ${i + 1} of ${ordered.length}`));
  }
  return out;
}

function rowSub(s: SessionRow, call?: string): string {
  // Older API builds omit the summary counters; show only what we have.
  const parts = [s.agent.name];
  if (call) parts.push(call);
  if (s.step_count != null) parts.push(plural(s.step_count, "step"));
  if (s.duration_ms) parts.push(seconds(s.duration_ms));
  return parts.join(" · ");
}

function matches(s: SessionRow, q: string): boolean {
  const hay = `${sessionTitle(s)} ${s.agent.name} ${s.id} ${s.external_session_id || ""}`.toLowerCase();
  return hay.includes(q);
}

function AgentFilter({ agents, value, onChange }: { agents?: Agent[]; value: string; onChange: (id: string) => void }) {
  const pop = usePopover();
  const current = agents?.find((a) => a.id === value);
  return (
    <div ref={pop.ref} style={{ position: "relative" }}>
      <button type="button" className="chip" aria-haspopup="menu" aria-expanded={pop.open} onClick={() => pop.setOpen(!pop.open)}>
        {current ? current.name : "All agents"}
        <Icon name="down" size={16} />
      </button>
      {pop.open && (
        <div className="menu" role="menu" style={{ top: 44, right: 0 }}>
          {[{ id: "", name: "All agents" }, ...(agents || [])].map((a) => (
            <button
              key={a.id || "all"}
              type="button"
              role="menuitemradio"
              aria-checked={a.id === value}
              className="mi"
              onClick={() => {
                onChange(a.id);
                pop.setOpen(false);
              }}
            >
              <span className="ell">{a.name}</span>
              {a.id === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function GoldenChip({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={onToggle} style={on ? { color: "var(--paper)" } : undefined}>
      <span
        aria-hidden="true"
        style={{ width: 24, height: 14, borderRadius: 7, background: on ? "var(--paper)" : "#2a2a27", position: "relative", flex: "none" }}
      >
        <span
          style={{
            position: "absolute",
            top: 2,
            left: on ? 12 : 2,
            width: 10,
            height: 10,
            borderRadius: 5,
            background: on ? "var(--night)" : "var(--fog)",
            transition: "left 160ms var(--ease)",
          }}
        />
      </span>
      Golden only
    </button>
  );
}

export function SessionsList() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams<{ id?: string }>();
  const searchRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const list = useSessionList();

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? (list.sessions || []).filter((s) => matches(s, needle)) : list.sessions || [];
  }, [list.sessions, q]);

  const setFilters = (agentId: string, golden: boolean) => router.replace(`${pathname}${buildQs(agentId, golden)}`, { scroll: false });
  const hrefs = rows.map((s) => `/sessions/${s.id}${list.qs}`);
  const current = rows.findIndex((s) => s.id === params.id);

  useListKeys({ hrefs, current, searchRef, extra: { g: () => setFilters(list.agentId, !list.golden) } });

  const calls = useMemo(() => callLabels(list.sessions || []), [list.sessions]);

  const sub =
    list.total == null ? "Loading sessions…" : `${int(list.total)} ${list.golden ? "golden " : ""}${list.total === 1 ? "session" : "sessions"} recorded`;

  return (
    <ListPane
      title="Sessions"
      sub={sub}
      actions={<AgentFilter agents={list.agents} value={list.agentId} onChange={(id) => setFilters(id, list.golden)} />}
      search={
        <div className="srow">
          {/* min-width 0 lets the search shrink so the chip stays inside the pane */}
          <div style={{ flex: 1, minWidth: 0, display: "flex" }}>
            <SearchBox value={q} onChange={setQ} placeholder="Task, agent or session id" inputRef={searchRef} />
          </div>
          <GoldenChip on={list.golden} onToggle={() => setFilters(list.agentId, !list.golden)} />
        </div>
      }
      keys={[
        { keys: "j k", label: "move" },
        { keys: "↵", label: "open" },
        { keys: "g", label: "golden" },
      ]}
    >
      {list.error && !list.sessions ? (
        <div style={{ padding: "12px 40px" }}>
          <ErrorNote error={list.error} onRetry={list.reload} />
        </div>
      ) : list.loading || !list.sessions ? (
        <SkeletonRows n={6} />
      ) : rows.length === 0 ? (
        <p className="lempty">
          {q ? "No session matches that search." : list.golden ? "No golden sessions yet." : "No sessions recorded yet."}
        </p>
      ) : (
        rows.map((s, i) => (
          <Row
            key={s.id}
            href={hrefs[i]}
            selected={s.id === params.id}
            title={sessionTitle(s)}
            right={shortTime(s.created_at)}
            sub={rowSub(s, calls.get(s.id))}
            subRight={s.is_golden ? "Golden" : undefined}
          />
        ))
      )}
    </ListPane>
  );
}
