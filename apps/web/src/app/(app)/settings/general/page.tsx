"use client";

import type { ReactNode } from "react";
import { Copy, Detail, DetailHeader, ErrorNote, SectionHead, SkeletonRows } from "@/components/ui";
import { API_BASE_URL, PROXY_BASE_URL, getSsoMetadata } from "@/lib/api";
import { useOrg } from "@/lib/data";
import { cap } from "@/lib/format";
import { useQuery } from "@/lib/query";

function Info({ label, hint, value, copy }: { label: string; hint?: string; value: ReactNode; copy?: string }) {
  return (
    <div className="fieldrow" style={{ padding: "14px 0", minHeight: 64 }}>
      <div style={{ flex: "none", width: 240 }}>
        <div>{label}</div>
        {hint && <div className="fog s13">{hint}</div>}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, justifyContent: "flex-end" }}>
        <span className="ell" style={{ minWidth: 0 }} title={copy}>
          {value}
        </span>
        {copy && <Copy text={copy} variant="ghost" />}
      </div>
    </div>
  );
}

export default function GeneralSettings() {
  const org = useOrg();
  const sso = useQuery("sso:metadata", getSsoMetadata, { staleMs: 300_000 });
  const o = org.data;

  return (
    <Detail>
      <DetailHeader crumb="Settings" title="General" meta={<span>Your organisation and where the Explorer talks to Meridian.</span>} />
      {org.error ? (
        <div style={{ marginTop: 32 }}>
          <ErrorNote error={org.error} onRetry={() => org.reload()} />
        </div>
      ) : !o ? (
        <SkeletonRows n={4} />
      ) : (
        <div style={{ maxWidth: "var(--block)", marginTop: 40, borderTop: "1px solid var(--rule)" }}>
          <Info label="Organisation" value={o.name} />
          <Info label="Organisation id" value={<span className="mono">{o.org_id}</span>} copy={o.org_id} />
          <Info label="Plan" value={`${cap(o.plan)} plan`} />
          <Info label="Data retention" hint="Sessions older than this are deleted" value={`${o.retention_days} days`} />
          <Info label="API base URL" value={<span className="mono">{API_BASE_URL}</span>} copy={API_BASE_URL} />
          <Info label="Proxy base URL" hint="Point your agent's provider SDK here" value={<span className="mono">{PROXY_BASE_URL}</span>} copy={PROXY_BASE_URL} />
        </div>
      )}

      <div style={{ maxWidth: "var(--block)" }}>
        <SectionHead title="Single sign-on" right="Give these to your identity provider" />
        {sso.error ? (
          <ErrorNote error={sso.error} onRetry={() => sso.reload()} />
        ) : !sso.data ? (
          <SkeletonRows n={3} />
        ) : (
          <div style={{ marginTop: 12, borderTop: "1px solid var(--rule)" }}>
            <Info label="SAML entity id" value={<span className="mono">{sso.data.saml_entity_id}</span>} copy={sso.data.saml_entity_id} />
            <Info label="SAML ACS URL" value={<span className="mono">{sso.data.acs_url}</span>} copy={sso.data.acs_url} />
            <Info label="OIDC redirect URI" value={<span className="mono">{sso.data.oidc_redirect_uri}</span>} copy={sso.data.oidc_redirect_uri} />
            <Info label="Roles it can map" value={<span className="fog">{sso.data.supported_roles.join(", ")}</span>} />
          </div>
        )}
      </div>
    </Detail>
  );
}
