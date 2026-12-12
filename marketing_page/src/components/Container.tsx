import type { ElementType, ReactNode } from "react";

/** 12-column grid, max 1320px, 32px side padding (20px mobile), 24px gutters. */
export default function Container({
  as: Tag = "div",
  className = "",
  children,
}: {
  as?: ElementType;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag
      className={`mx-auto grid w-full max-w-[1320px] grid-cols-12 gap-x-6 px-5 md:px-8 ${className}`}
    >
      {children}
    </Tag>
  );
}
