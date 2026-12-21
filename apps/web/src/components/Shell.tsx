"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ROLES, getRole, setRole, type Role } from "@/lib/api";
import { useAgents, useAllAlarms } from "@/lib/data";
import { invalidate } from "@/lib/query";
import { Icon, Logo, type IconName } from "./icons";
import { usePopover, useToast } from "./ui";

const NAV: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Home", icon: "home" },
  { href: "/sessions", label: "Sessions", icon: "sessions" },
  { href: "/behaviour", label: "Behaviour", icon: "behaviour" },
  { href: "/alarms", label: "Alarms", icon: "alarms" },
  { href: "/replay", label: "Replay", icon: "replay" },
  { href: "/protect", label: "Protect", icon: "protect" },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/agents");
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { data: agents } = useAgents();
  const { data: alarms } = useAllAlarms(agents);
  const openAlarms = alarms?.filter((a) => a.status === "open").length ?? 0;
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [entering, setEntering] = useState(false);

  // Arriving from the landing page ("Enter the Explorer"): the page settles in from night.
  useEffect(() => {
    let fromLanding = false;
    try {
      const url = new URL(window.location.href);
      const ref = document.referrer ? new URL(document.referrer) : null;
      fromLanding = url.searchParams.get("from") === "landing" || (!!ref && ref.origin !== window.location.origin);
      if (url.searchParams.get("from") === "landing") {
        url.searchParams.delete("from");
        window.history.replaceState(null, "", url.pathname + url.search + url.hash);
      }
      if (sessionStorage.getItem("meridian_entered")) fromLanding = false;
      sessionStorage.setItem("meridian_entered", "1");
    } catch {
      fromLanding = false;
    }
    if (!fromLanding) return;
    setEntering(true);
    const t = window.setTimeout(() => setEntering(false), 760);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className={`app ${entering ? "entering" : ""}`}>
      {entering && <div className="entry-veil" aria-hidden="true" />}
      <nav className="rail" aria-label="Main">
        <Link href="/" className="logo" aria-label="Meridian home">
          <Logo size={22} />
        </Link>
        <button type="button" className="srch" aria-label="Search (Ctrl K)" title="Search  ⌘K" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" />
        </button>
        <div className="sep" />
        {NAV.map((n) => {
          const on = isActive(pathname, n.href);
          return (
            <Link key={n.href} href={n.href} className={`ri ${on ? "on" : ""}`} aria-current={on ? "page" : undefined}>
              <span className="ic">
                <Icon name={n.icon} />
                {n.icon === "alarms" && openAlarms > 0 && <i className="bdg" aria-label={`${openAlarms} open alarms`} />}
              </span>
              <span>{n.label}</span>
            </Link>
          );
        })}
        <div className="sp" />
        <Link href="/settings" className={`ri ${isActive(pathname, "/settings") ? "on" : ""}`} aria-current={isActive(pathname, "/settings") ? "page" : undefined}>
          <span className="ic">
            <Icon name="settings" />
          </span>
          <span>Settings</span>
        </Link>
        <UserMenu />
      </nav>
      <div className="main-split" style={{ flex: 1, display: "flex", minWidth: 0, minHeight: 0 }}>
        {children}
      </div>
      {paletteOpen && <Palette onClose={() => setPaletteOpen(false)} />}
    </div>
  );
}

function initials(role: Role) {
  return role === "Security Admin" ? "SA" : role === "Viewer" ? "VI" : "EN";
}

function UserMenu() {
  const { open, setOpen, ref } = usePopover();
  const [role, setRoleState] = useState<Role>("Engineer");
  const { org } = useAgents();
  const toast = useToast();
  useEffect(() => setRoleState(getRole()), []);

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button type="button" className="av" aria-label="Account" aria-expanded={open} onClick={() => setOpen(!open)}>
        {initials(role)}
      </button>
      {open && (
        <div className="menu" style={{ left: 52, bottom: 0, width: 264 }} role="menu">
          <div style={{ padding: "8px 10px 10px" }}>
            <div>Signed in as {role}</div>
            <div className="fog s13">Roles are sent to the API as a header until SSO is set up.</div>
          </div>
          <div className="hr" />
          <div className="fog s12" style={{ padding: "6px 10px" }}>
            Role
          </div>
          {ROLES.map((r) => (
            <button
              key={r}
              type="button"
              role="menuitemradio"
              aria-checked={r === role}
              className="mi"
              onClick={() => {
                setRole(r);
                setRoleState(r);
                setOpen(false);
                invalidate("");
                toast.show(`Now acting as ${r}`);
              }}
            >
              <span>{r}</span>
              {r === role && <Icon name="check" size={16} />}
            </button>
          ))}
          <div className="hr" />
          <div className="mi">
            <span className="fog">Organisation</span>
            <span className="ell">{org?.name || "—"}</span>
          </div>
          <Link href="/weather" className="mi" onClick={() => setOpen(false)}>
            <span>Model weather</span>
            <Icon name="out" size={16} />
          </Link>
        </div>
      )}
    </div>
  );
}

type PaletteItem = { group: string; label: string; hint?: string; href: string };

function Palette({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { data: agents } = useAgents();
  const { data: alarms } = useAllAlarms(agents);
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  const items = useMemo<PaletteItem[]>(() => {
    const pages: PaletteItem[] = [
      ...NAV.map((n) => ({ group: "Go to", label: n.label, href: n.href })),
      { group: "Go to", label: "Settings", href: "/settings" },
      { group: "Go to", label: "Model weather", href: "/weather" },
      { group: "Actions", label: "Add agent", href: "/agents/new" },
      { group: "Actions", label: "New replay", href: "/replay/new" },
      { group: "Actions", label: "Provider keys", href: "/settings/keys" },
      { group: "Actions", label: "Alert channels", href: "/settings/notifications" },
    ];
    const ag = (agents || []).map((a) => ({ group: "Agents", label: a.name, hint: a.default_provider, href: `/behaviour/${a.id}` }));
    const al = (alarms || [])
      .filter((a) => a.status !== "resolved")
      .map((a) => ({ group: "Alarms", label: `Behaviour drift on ${a.agent.name}`, hint: a.status, href: `/alarms/${a.id}` }));
    const all = [...pages, ...ag, ...al];
    const needle = q.trim().toLowerCase();
    return needle ? all.filter((i) => `${i.label} ${i.hint || ""} ${i.group}`.toLowerCase().includes(needle)) : all;
  }, [agents, alarms, q]);

  useEffect(() => setIdx(0), [q]);

  const pick = (i: PaletteItem | undefined) => {
    if (!i) return;
    onClose();
    router.push(i.href);
  };

  let lastGroup = "";
  return (
    <div className="scrim" data-modal-open onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
        <div className="pin">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={q}
            placeholder="Search pages, agents and alarms"
            aria-label="Search"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setIdx((i) => Math.min(items.length - 1, i + 1));
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setIdx((i) => Math.max(0, i - 1));
              } else if (e.key === "Enter") {
                pick(items[idx]);
              } else if (e.key === "Escape") {
                onClose();
              }
            }}
          />
          <span className="k">esc</span>
        </div>
        <div className="pl">
          {items.length === 0 && <div className="fog" style={{ padding: 14 }}>Nothing matches “{q}”.</div>}
          {items.map((it, i) => {
            const head = it.group !== lastGroup ? <div className="pg">{it.group}</div> : null;
            lastGroup = it.group;
            return (
              <div key={`${it.group}-${it.href}-${i}`}>
                {head}
                <button type="button" className={`po ${i === idx ? "on" : ""}`} onMouseEnter={() => setIdx(i)} onClick={() => pick(it)}>
                  <span>{it.label}</span>
                  {it.hint && <span className="fog s13">{it.hint}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
