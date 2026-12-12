import type { ReactNode } from "react";

/** Pill link: `signal` (yellow, ink text) or `outline`. */
export default function PillLink({
  href,
  variant = "signal",
  className = "",
  children,
}: {
  href: string;
  variant?: "signal" | "outline";
  className?: string;
  children: ReactNode;
}) {
  const v =
    variant === "signal"
      ? "bg-signal text-ink hover:brightness-95"
      : "border border-current bg-transparent hover:bg-current/10";
  return (
    <a
      href={href}
      className={`inline-flex h-11 items-center rounded-full px-6 text-[15px] font-medium transition-[filter,background-color] duration-300 ${v} ${className}`}
    >
      {children}
    </a>
  );
}
