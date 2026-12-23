"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useCanWrite, VIEWER_TIP } from "@/lib/role";
import { Icon, type IconName } from "./icons";

/* ---------------- buttons ---------------- */

type BtnProps = {
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  icon?: IconName;
  size?: "md" | "sm";
  href?: string;
  external?: boolean;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">;

export function Button({ children, variant = "secondary", icon, size = "md", href, external, className = "", ...rest }: BtnProps) {
  const cls = `btn ${variant === "primary" ? "y" : variant === "ghost" ? "g" : variant === "danger" ? "x" : ""} ${size === "sm" ? "sm" : ""} ${className}`;
  const inner = (
    <>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </>
  );
  if (href) {
    return external ? (
      <a className={cls} href={href} target="_blank" rel="noreferrer">
        {inner}
      </a>
    ) : (
      <Link className={cls} href={href}>
        {inner}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} {...rest}>
      {inner}
    </button>
  );
}

/** A button that changes data. Viewers can't change anything, so for them it is disabled and says why. */
export function WriteButton({ disabled, title, ...props }: BtnProps) {
  const canWrite = useCanWrite();
  return <Button {...props} disabled={disabled || !canWrite} title={canWrite ? title : VIEWER_TIP} />;
}

export function IconButton({ icon, label, onClick, href }: { icon: IconName; label: string; onClick?: () => void; href?: string }) {
  if (href)
    return (
      <Link className="ib" href={href} aria-label={label} title={label}>
        <Icon name={icon} size={18} />
      </Link>
    );
  return (
    <button type="button" className="ib" aria-label={label} title={label} onClick={onClick}>
      <Icon name={icon} size={18} />
    </button>
  );
}

/* ---------------- small pieces ---------------- */

export const Dot = ({ tone = "red" }: { tone?: "red" | "yellow" }) => <i className={`dot ${tone === "yellow" ? "y" : ""}`} />;

export const Sep = () => <span className="dt">·</span>;

export function Status({ label, bad }: { label: string; bad?: boolean }) {
  return (
    <span className={`st ${bad ? "" : "q"}`}>
      {bad && <Dot />}
      {label}
    </span>
  );
}

export function Kbd({ keys, label }: { keys: string; label: string }) {
  return (
    <span>
      {keys.split(" ").map((k) => (
        <span key={k} className="k">
          {k}
        </span>
      ))}{" "}
      {label}
    </span>
  );
}

export function Tip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <span className="tipwrap" tabIndex={0} aria-label={`${title}: ${typeof children === "string" ? children : ""}`}>
      <Icon name="info" size={14} />
      <span className="tip" role="tooltip">
        <b>{title}</b>
        {children}
      </span>
    </span>
  );
}

export function Nums({ items }: { items: { label: ReactNode; value: ReactNode }[] }) {
  return (
    <div className="nums">
      {items.map((it, i) => (
        <div className="num" key={i}>
          <div className="l">{it.label}</div>
          <div className="v">{it.value}</div>
        </div>
      ))}
    </div>
  );
}

export type TabItem = { key: string; label: string; count?: number | string; href?: string };

export function Tabs({ items, active, onChange }: { items: TabItem[]; active: string; onChange?: (k: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((t) => {
        const inner = (
          <>
            {t.label}
            {t.count != null && <span className="n">{t.count}</span>}
          </>
        );
        const cls = `tab ${t.key === active ? "on" : ""}`;
        return t.href ? (
          <Link key={t.key} href={t.href} className={cls} role="tab" aria-selected={t.key === active}>
            {inner}
          </Link>
        ) : (
          <button key={t.key} type="button" className={cls} role="tab" aria-selected={t.key === active} onClick={() => onChange?.(t.key)}>
            {inner}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className="tog"
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

export function Range({ value, min, max, onChange, label, disabled }: { value: number; min: number; max: number; onChange: (v: number) => void; label: string; disabled?: boolean }) {
  const pctFill = max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0;
  return (
    <input
      className="range"
      type="range"
      min={min}
      max={max}
      value={value}
      aria-label={label}
      disabled={disabled}
      style={{ ["--pct" as string]: `${pctFill}%` }}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}

export function Select({ value, onChange, options, label, mono, disabled }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[]; label: string; mono?: boolean; disabled?: boolean }) {
  return (
    <div className="selwrap">
      <select className={`inp ${mono ? "mono" : ""}`} value={value} aria-label={label} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon name="down" size={16} />
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} className={o.value === value ? "on" : ""} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, right }: { label: string; hint?: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div>
      <div className="lbl">
        <span>{label}</span>
        {right}
      </div>
      {children}
      {hint && <p className="help">{hint}</p>}
    </div>
  );
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span>{text}</span>
      {action}
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="note" role="alert">
      <span style={{ color: "var(--drift)" }}>
        <Icon name="alert" size={16} />
      </span>
      <div style={{ flex: 1 }}>
        <b>Couldn&apos;t load this.</b> {error.message}
      </div>
      {onRetry && (
        <Button size="sm" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function SkeletonRows({ n = 4 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <div className="sk" key={i} aria-hidden="true">
          <i style={{ width: `${70 - (i % 3) * 10}%` }} />
          <i />
        </div>
      ))}
    </>
  );
}

export function Copy({ text, label = "Copy", variant = "secondary" }: { text: string; label?: string; variant?: "primary" | "secondary" | "ghost" }) {
  const toast = useToast();
  return (
    <Button
      variant={variant}
      icon="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast.show("Copied to clipboard");
        } catch {
          toast.show("Couldn't copy. Select the text and copy it by hand.", { bad: true });
        }
      }}
    >
      {label}
    </Button>
  );
}

/* ---------------- list pane ---------------- */

export function ListPane({
  title,
  sub,
  actions,
  tabs,
  search,
  children,
  keys,
}: {
  title: string;
  sub: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
  search?: ReactNode;
  children: ReactNode;
  keys?: { keys: string; label: string }[];
}) {
  return (
    <aside className="lp" aria-label={title}>
      <header className="lh">
        <div className="tr">
          <h1 className="title" style={{ margin: 0 }}>
            {title}
          </h1>
          <div className="ia">{actions}</div>
        </div>
        <p className="sub">{sub}</p>
        {tabs}
        {search}
      </header>
      <div className="rows" data-rows>
        {children}
      </div>
      {keys && (
        <footer className="lf">
          {keys.map((k) => (
            <Kbd key={k.label} keys={k.keys} label={k.label} />
          ))}
        </footer>
      )}
    </aside>
  );
}

export function SearchBox({ value, onChange, placeholder, inputRef }: { value: string; onChange: (v: string) => void; placeholder: string; inputRef?: React.RefObject<HTMLInputElement | null> }) {
  return (
    <label className="search">
      <Icon name="search" size={16} />
      <input ref={inputRef} value={value} placeholder={placeholder} aria-label={placeholder} onChange={(e) => onChange(e.target.value)} />
      {!value && <span className="k">/</span>}
    </label>
  );
}

export function Row({
  href,
  selected,
  dot,
  title,
  right,
  sub,
  subRight,
  mono,
}: {
  href: string;
  selected?: boolean;
  dot?: boolean;
  title: ReactNode;
  right?: ReactNode;
  sub?: ReactNode;
  subRight?: ReactNode;
  mono?: boolean;
}) {
  return (
    <Link href={href} className={`row ${selected ? "sel" : ""}`} data-row data-selected={selected ? "true" : undefined} aria-current={selected ? "page" : undefined} scroll={false}>
      {dot && <i className="dot" />}
      <div className="a">
        <span className="t">{title}</span>
        <span className="r tn">{right}</span>
      </div>
      {(sub || subRight) && (
        <div className="b">
          <span className={`t ${mono ? "mono" : ""}`}>{sub}</span>
          <span className="r">{subRight}</span>
        </div>
      )}
    </Link>
  );
}

export function Group({ label, count }: { label: string; count?: number }) {
  return (
    <div className="grp">
      <span>{label}</span>
      {count != null && <span className="dim">{count}</span>}
    </div>
  );
}

/* ---------------- detail pane ---------------- */

export function Detail({ children }: { children: ReactNode }) {
  return (
    <main className="dp">
      <div className="dp-inner">{children}</div>
    </main>
  );
}

/**
 * Detail body on two columns: the main content, and a side column of supporting facts.
 * The side column sits on the right on wide screens and drops below the main content otherwise.
 */
export function Split({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  if (!aside) return <>{children}</>;
  return (
    <div className="split">
      <div className="split-main">{children}</div>
      <aside className="split-aside">{aside}</aside>
    </div>
  );
}

/** A titled list of label/value rows for the side column. Rows with an empty value are skipped. */
export function Facts({ title, rows, foot }: { title: string; rows: [ReactNode, ReactNode][]; foot?: ReactNode }) {
  const shown = rows.filter(([, v]) => v != null && v !== "" && v !== false);
  if (!shown.length && !foot) return null;
  return (
    <section className="facts" aria-label={title}>
      <h3>{title}</h3>
      {shown.map(([k, v], i) => (
        <div className="fr" key={i}>
          <span className="fk">{k}</span>
          <span className="fv">{v}</span>
        </div>
      ))}
      {foot && <div className="ff">{foot}</div>}
    </section>
  );
}

export function DetailHeader({ crumb, title, meta, actions }: { crumb?: ReactNode; title: ReactNode; meta?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="dh">
      <div style={{ minWidth: 0 }}>
        {crumb && <div className="crumb">{crumb}</div>}
        <h2 className="title" style={{ margin: 0 }}>
          {title}
        </h2>
        {meta && <div className="meta">{meta}</div>}
      </div>
      {actions && <div className="acts">{actions}</div>}
    </header>
  );
}

export function SectionHead({ title, count, right }: { title: string; count?: ReactNode; right?: ReactNode }) {
  return (
    <div className="sh">
      <b>
        {title}
        {count != null && (
          <span className="fog" style={{ fontWeight: 400, marginLeft: 6 }}>
            {count}
          </span>
        )}
      </b>
      {right && <span className="fog s13">{right}</span>}
    </div>
  );
}

export function CenterEmpty({ text, action }: { text: string; action?: ReactNode }) {
  return (
    <main className="dp" style={{ display: "grid", placeItems: "center" }}>
      <div style={{ textAlign: "center", color: "var(--fog)" }}>
        <p style={{ margin: 0 }}>{text}</p>
        {action && <div style={{ marginTop: 16, display: "flex", justifyContent: "center" }}>{action}</div>}
      </div>
    </main>
  );
}

/* ---------------- toast ---------------- */

type ToastItem = { id: number; text: string; bad?: boolean; undo?: () => void };
const ToastCtx = createContext<{ show: (text: string, opts?: { bad?: boolean; undo?: () => void }) => void }>({ show: () => undefined });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const idRef = useRef(0);
  const show = useCallback((text: string, opts: { bad?: boolean; undo?: () => void } = {}) => {
    const id = ++idRef.current;
    setItems((prev) => [...prev.slice(-2), { id, text, ...opts }]);
    window.setTimeout(() => setItems((prev) => prev.filter((t) => t.id !== id)), opts.bad ? 6000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={{ show }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.bad ? "bad" : ""}`}>
            <Icon name={t.bad ? "alert" : "check"} size={16} />
            <span style={{ padding: "12px 0" }}>{t.text}</span>
            {t.undo ? (
              <button
                type="button"
                className="u"
                onClick={() => {
                  t.undo?.();
                  setItems((prev) => prev.filter((x) => x.id !== t.id));
                }}
              >
                Undo
              </button>
            ) : (
              <span style={{ width: 8 }} />
            )}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/* ---------------- popover ---------------- */

export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return { open, setOpen, ref };
}
