"use client";

import { useState } from "react";
import { Icon } from "@/components/icons";
import { Button, Detail, DetailHeader, Empty, ErrorNote, SectionHead, Select, SkeletonRows, useToast, WriteButton } from "@/components/ui";
import { PROVIDERS, listKeys, upsertKey, type Provider } from "@/lib/api";
import { useAgents } from "@/lib/data";
import { invalidate, useQuery } from "@/lib/query";
import { useRole } from "../shared";

/**
 * Keys are stored once per organisation (encrypted_provider_keys has a unique org+provider),
 * but the API addresses them through an agent: any agent of the org reads and writes the same set.
 */
export default function KeysSettings() {
  const role = useRole();
  const toast = useToast();
  const agentsQ = useAgents();
  const via = agentsQ.data?.[0];
  const keysQ = useQuery(via ? `keys:${via.id}` : null, () => listKeys(via!.id));
  const stored = new Set((keysQ.data || []).map((k) => k.provider));
  const firstMissing = PROVIDERS.find((p) => !stored.has(p)) || PROVIDERS[0];

  const [provider, setProvider] = useState<Provider | null>(null);
  const [secret, setSecret] = useState("");
  const [pending, setPending] = useState(false);
  const chosen = provider || firstMissing;

  async function store(e: React.FormEvent) {
    e.preventDefault();
    if (!via || !secret.trim()) return;
    setPending(true);
    try {
      await upsertKey(via.id, chosen, secret.trim());
      setSecret("");
      setProvider(null);
      toast.show(`${chosen} key ${stored.has(chosen) ? "replaced" : "stored"}`);
      invalidate("keys:");
    } catch (err) {
      toast.show((err as Error).message, { bad: true });
    } finally {
      setPending(false);
    }
  }

  const error = agentsQ.error || keysQ.error;
  return (
    <Detail>
      <DetailHeader
        crumb="Settings"
        title="Provider keys"
        meta={<span>Encrypted with AES-256-GCM and shared by every agent in {agentsQ.org?.name || "your organisation"}. A key is never shown again.</span>}
      />
      {role === "Viewer" && (
        <div className="note" style={{ marginTop: 32, maxWidth: "var(--block)", alignItems: "center" }}>
          <Icon name="lock" size={16} />
          <span>
            <b>Only Engineers and Security Admins can add or rotate keys.</b> You are signed in as Viewer.
          </span>
        </div>
      )}
      {error ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={error} onRetry={() => (agentsQ.error ? agentsQ.reload() : keysQ.reload())} />
        </div>
      ) : agentsQ.data && !via ? (
        <div style={{ marginTop: 32, maxWidth: "var(--block)" }}>
          <Empty text="Keys are added through an agent. Add your first agent, then come back." action={<Button href="/agents/new">Add agent</Button>} />
        </div>
      ) : !keysQ.data ? (
        <SkeletonRows n={4} />
      ) : (
        <>
          <table className="tbl" style={{ marginTop: 32, maxWidth: "var(--block)" }}>
            <thead>
              <tr>
                <th>Provider</th>
                <th className="pl" style={{ width: 200 }}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody>
              {PROVIDERS.map((p) => (
                <tr key={p}>
                  <td>{p}</td>
                  <td className={`pl ${stored.has(p) ? "" : "fog"}`}>{stored.has(p) ? "Stored" : "Not added"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <form onSubmit={store} style={{ maxWidth: "var(--block)" }}>
            <SectionHead title={`${stored.has(chosen) ? "Replace" : "Add"} ${chosen} key`} />
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <div style={{ width: 180, flex: "none" }}>
                <Select label="Provider" value={chosen} onChange={(v) => setProvider(v as Provider)} options={PROVIDERS.map((p) => ({ value: p, label: p }))} />
              </div>
              <input
                className="inp mono"
                type="password"
                autoComplete="off"
                aria-label={`${chosen} API key`}
                placeholder="Paste the key"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                style={{ flex: 1 }}
              />
              <WriteButton variant="primary" type="submit" icon="lock" disabled={pending || !secret.trim()}>
                {pending ? "Storing…" : "Encrypt & store"}
              </WriteButton>
            </div>
            <p className="help">Encrypted before it is saved. Meridian uses it to call {chosen} for this organisation&apos;s agents.</p>
          </form>
        </>
      )}
    </Detail>
  );
}
