"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  CreditCard,
  FileSearch,
  FlaskConical,
  Globe,
  LayoutDashboard,
  Menu,
  Moon,
  Radio,
  Sun,
  X,
} from "lucide-react";
import { getCurrentRole, setCurrentRole, type MeridianRole } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/recorder", label: "Flight Recorder", icon: Radio },
  { href: "/fingerprint", label: "Behaviour Fingerprint", icon: Activity },
  { href: "/alarms", label: "Drift Alarms", icon: AlertTriangle },
  { href: "/replay", label: "Replay & Attack Lab", icon: FlaskConical },
  { href: "/root-cause", label: "Root Cause", icon: FileSearch },
  { href: "/billing", label: "Billing & Vault", icon: CreditCard },
  { href: "/weather", label: "Weather Report", icon: Globe },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lightMode, setLightMode] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [role, setRole] = useState<MeridianRole>("Engineer");

  useEffect(() => {
    setRole(getCurrentRole());
    if (typeof window !== "undefined") {
      setLightMode(window.localStorage.getItem("meridian_theme") === "light");
    }
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (lightMode) {
      root.classList.add("light");
      root.classList.remove("dark");
    } else {
      root.classList.add("dark");
      root.classList.remove("light");
    }
    if (typeof window !== "undefined") {
      window.localStorage.setItem("meridian_theme", lightMode ? "light" : "dark");
    }
  }, [lightMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setShortcutsOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Mobile Header */}
      <header
        className="flex items-center justify-between border-b px-4 py-3 md:hidden"
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span
            className="inline-block h-3 w-3 rounded-xs"
            style={{ backgroundColor: "var(--accent)" }}
          />
          <span>meridian</span>
        </Link>
        <button
          type="button"
          aria-label="Toggle navigation"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="rounded border p-1.5"
          style={{ borderColor: "var(--border)" }}
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </header>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? "block" : "hidden"
        } w-full shrink-0 border-b md:block md:w-64 md:border-b-0 md:border-r`}
        style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
      >
        <div className="flex h-full flex-col justify-between p-4">
          <div>
            <Link
              href="/"
              className="mb-6 hidden items-center gap-2.5 px-2 py-1 text-lg font-bold tracking-tight md:flex"
            >
              <span
                className="inline-block h-3.5 w-3.5 rounded-xs"
                style={{ backgroundColor: "var(--accent)" }}
              />
              <span>meridian</span>
              <span
                className="ml-auto rounded px-1.5 py-0.5 text-[10px] font-mono uppercase text-black"
                style={{ backgroundColor: "var(--accent)" }}
              >
                v1.0
              </span>
            </Link>

            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                      active ? "border font-semibold" : "opacity-80 hover:opacity-100"
                    }`}
                    style={
                      active
                        ? { borderColor: "var(--border)", backgroundColor: "var(--bg)", color: "var(--accent-fg)" }
                        : undefined
                    }
                  >
                    <Icon className="h-4 w-4 opacity-80" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div
            className="mt-6 flex items-center justify-between gap-2 border-t pt-4"
            style={{ borderColor: "var(--border)" }}
          >
            <button
              type="button"
              onClick={() => setLightMode((prev) => !prev)}
              className="flex items-center gap-2 rounded border px-2.5 py-1.5 text-xs font-medium"
              style={{ borderColor: "var(--border)" }}
            >
              {lightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
              <span>{lightMode ? "Dark" : "Cream"}</span>
            </button>

            <select
              aria-label="RBAC Role"
              value={role}
              onChange={(e) => {
                const next = e.target.value as MeridianRole;
                setRole(next);
                setCurrentRole(next);
              }}
              className="rounded border bg-transparent px-2 py-1.5 font-mono text-[11px] outline-none"
              style={{ borderColor: "var(--border)" }}
              title="Active RBAC Role"
            >
              <option value="Engineer" className="bg-neutral-900 text-white">Engineer</option>
              <option value="Security Admin" className="bg-neutral-900 text-white">Security Admin</option>
              <option value="Viewer" className="bg-neutral-900 text-white">Viewer</option>
            </select>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-8">{children}</main>

      {/* Keyboard Shortcuts Modal */}
      {shortcutsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div
            className="w-full max-w-md rounded-lg border p-6"
            style={{ borderColor: "var(--border)", backgroundColor: "var(--surface)" }}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-base font-semibold">Keyboard Shortcuts</h2>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                className="rounded p-1 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2 text-sm">
              <li className="flex justify-between">
                <span style={{ color: "var(--muted)" }}>Toggle shortcuts help</span>
                <kbd className="rounded border px-2 py-0.5 font-mono text-xs">?</kbd>
              </li>
              <li className="flex justify-between">
                <span style={{ color: "var(--muted)" }}>Close modal / drawer</span>
                <kbd className="rounded border px-2 py-0.5 font-mono text-xs">Esc</kbd>
              </li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
