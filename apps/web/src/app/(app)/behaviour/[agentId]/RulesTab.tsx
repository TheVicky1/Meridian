"use client";

import { useState, type FormEvent } from "react";
import { Dot, Empty, ErrorNote, SkeletonRows, useToast, WriteButton } from "@/components/ui";
import { createRule, getSession, listSessions, setRuleStatus, type Fingerprint, type Rule } from "@/lib/api";
import { useRules } from "@/lib/data";
import { int, plural } from "@/lib/format";
import { invalidate, useQuery } from "@/lib/query";

const SOURCE: Record<Rule["source"], string> = { manual: "Manual", auto_mined: "Auto-mined" };
const STATUS: Record<Rule["status"], string> = { active: "Active", suggested: "Suggested", disabled: "Disabled" };

function ruleText(r: Rule): string {
  const s = r.rule_spec;
  if (s.first && s.second) return `${s.first} ${s.type || "precedes"} ${s.second}`;
  if (s.tool) return `${s.tool} ${s.type || ""}`.trim();
  return s.type || "";
}

/** Tool names this agent actually calls, read from its 10 newest sessions. */
async function recentTools(agentId: string): Promise<string[]> {
  const page = await listSessions(agentId, { pageSize: 10 });
  const details = await Promise.allSettled(page.items.map((s) => getSession(s.id)));
  const names = new Set<string>();
  for (const d of details) {
    if (d.status !== "fulfilled") continue;
    for (const step of d.value.cassette.steps || []) for (const c of step.tool_calls || []) if (c.name) names.add(c.name);
  }
  return Array.from(names);
}

function RuleAction({ rule, agentId }: { rule: Rule; agentId: string }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const next: { status: Rule["status"]; label: string; done: string; variant: "secondary" | "ghost" } =
    rule.status === "suggested"
      ? { status: "active", label: "Approve", done: "approved", variant: "secondary" }
      : rule.status === "active"
        ? { status: "disabled", label: "Disable", done: "disabled", variant: "ghost" }
        : { status: "active", label: "Enable", done: "enabled", variant: "ghost" };
  const run = async () => {
    setPending(true);
    try {
      await setRuleStatus(agentId, rule.id, next.status);
      toast.show(`“${rule.name}” ${next.done}`);
      invalidate("rules:", "fp:");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Couldn't change the rule.", { bad: true });
    } finally {
      setPending(false);
    }
  };
  return (
    <WriteButton size="sm" variant={next.variant} disabled={pending} onClick={run}>
      {next.label}
    </WriteButton>
  );
}

function NewRule({ agentId, rules }: { agentId: string; rules: Rule[] }) {
  const toast = useToast();
  const tools = useQuery(`ruletools:${agentId}`, () => recentTools(agentId), { staleMs: 120_000 });
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);

  const known = new Set(tools.data || []);
  for (const r of rules) {
    if (r.rule_spec.first) known.add(r.rule_spec.first);
    if (r.rule_spec.second) known.add(r.rule_spec.second);
  }
  const options = Array.from(known).sort();
  const a = first.trim();
  const b = second.trim();
  const valid = a && b && a !== b;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setPending(true);
    try {
      const created = await createRule(agentId, name.trim() || `${a} before ${b}`, a, b);
      toast.show(`Rule “${created.name}” added`);
      setFirst("");
      setSecond("");
      setName("");
      invalidate("rules:", "fp:");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Couldn't add the rule.", { bad: true });
    } finally {
      setPending(false);
    }
  };

  const listId = `tools-${agentId}`;
  return (
    <section aria-label="New rule">
      <div className="sh">
        <b>New rule</b>
      </div>
      <p className="cap">Every time the second tool runs, the first must already have run in the same session.</p>
      <form onSubmit={submit} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <datalist id={listId}>
          {options.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
        <input className="inp mono" style={{ width: 200 }} list={listId} value={first} onChange={(e) => setFirst(e.target.value)} placeholder="first tool" aria-label="First tool" />
        <span className="fog">precedes</span>
        <input className="inp mono" style={{ width: 200 }} list={listId} value={second} onChange={(e) => setSecond(e.target.value)} placeholder="second tool" aria-label="Second tool" />
        <input className="inp" style={{ width: 180 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name (optional)" aria-label="Rule name" maxLength={120} />
        <WriteButton type="submit" variant="primary" disabled={pending || !valid}>
          {pending ? "Adding…" : "Add rule"}
        </WriteButton>
      </form>
      {a && b && a === b && <p className="err">Pick two different tools.</p>}
    </section>
  );
}

export function RulesTab({ agentId, fp }: { agentId: string; fp: Fingerprint | null | undefined }) {
  const rulesQ = useRules(agentId);
  const rules = rulesQ.data;
  const byRule = fp?.rule_violations.by_rule || {};
  const matched = (rules || []).reduce((n, r) => n + (byRule[r.name] || 0), 0);
  const unmatched = Math.max(0, (fp?.rule_violations.total_violations || 0) - matched);

  return (
    <>
      <p className="cap" style={{ margin: "24px 0 8px" }}>
        Auto-mined rules come from patterns in golden sessions. Approve one to start counting violations.
      </p>
      {rulesQ.error && !rules ? (
        <ErrorNote error={rulesQ.error} onRetry={() => rulesQ.reload()} />
      ) : !rules ? (
        <SkeletonRows n={3} />
      ) : rules.length === 0 ? (
        <Empty text="No rules yet. Add the first one below." />
      ) : (
        <table className="tbl">
          <thead>
            <tr>
              <th>Rule</th>
              <th style={{ width: 140 }}>Source</th>
              <th style={{ width: 120 }}>Status</th>
              <th className="r" style={{ width: 100 }}>
                Violations
              </th>
              <th style={{ width: 120 }} />
            </tr>
          </thead>
          <tbody>
            {rules.map((r) => {
              const n = byRule[r.name] || 0;
              const live = r.status === "active";
              return (
                <tr key={r.id}>
                  <td style={{ height: 60 }}>
                    <div>{r.name}</div>
                    <div className="mono dim" style={{ marginTop: 2 }}>
                      {ruleText(r)}
                    </div>
                  </td>
                  <td className="fog">{SOURCE[r.source] || r.source}</td>
                  <td className={live ? "" : "fog"}>{STATUS[r.status] || r.status}</td>
                  <td className="r">
                    {r.status === "disabled" ? (
                      <span className="fog">—</span>
                    ) : (
                      <span className="st" style={{ justifyContent: "flex-end" }}>
                        {live && n > 0 && <Dot />}
                        <span className={live && n > 0 ? "" : "fog"}>{int(n)}</span>
                      </span>
                    )}
                  </td>
                  <td className="r" style={{ paddingRight: 0 }}>
                    <RuleAction rule={r} agentId={agentId} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {unmatched > 0 && (
        <p className="fog s13" style={{ margin: "12px 0 0" }}>
          {plural(unmatched, "more violation")} {unmatched === 1 ? "isn't" : "aren't"} linked to a rule listed here.
        </p>
      )}
      <div style={{ height: 8 }} />
      <NewRule key={agentId} agentId={agentId} rules={rules || []} />
    </>
  );
}
