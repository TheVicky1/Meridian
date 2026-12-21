import type { ReactElement } from "react";

const PATHS: Record<string, ReactElement> = {
  home: <path d="M4.5 10.2 12 4l7.5 6.2V19a1 1 0 0 1-1 1H15v-5.5H9V20H5.5a1 1 0 0 1-1-1z" />,
  sessions: (
    <>
      <rect x="4" y="4.5" width="16" height="15" rx="2.5" />
      <path d="M8 9h8M8 12h8M8 15h5" />
    </>
  ),
  behaviour: (
    <>
      <path d="M5.2 9.5A7.5 7.5 0 0 1 18.6 8" />
      <path d="M8.2 18.6c.9-1.9 1.3-4 1.3-6.2a2.5 2.5 0 0 1 5 0c0 2.7-.4 5.2-1.3 7.4" />
      <path d="M5.3 15.6c.5-1 .7-2.1.7-3.3" />
      <path d="M18 11.4c.2 2.4 0 4.6-.6 6.6" />
    </>
  ),
  alarms: (
    <>
      <path d="M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14z" />
      <path d="M10 21h4" />
    </>
  ),
  replay: (
    <>
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
      <path d="M4.5 4.5v4h4" />
      <path d="M10.5 9.5v5l4-2.5z" />
    </>
  ),
  protect: <path d="M12 3.8 18.5 6v5.2c0 4-2.7 7.3-6.5 8.8-3.8-1.5-6.5-4.8-6.5-8.8V6z" />,
  settings: (
    <>
      <path d="M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9" />
      <circle cx="15" cy="7.5" r="2" />
      <circle cx="9" cy="16.5" r="2" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 3.5 3.5" />
    </>
  ),
  down: <path d="m7 10 5 5 5-5" />,
  right: <path d="m10 7 5 5-5 5" />,
  filter: <path d="M4.5 7h15M7.5 12h9M10.5 17h3" />,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 11.5v4.5M12 8.2v.1" />
    </>
  ),
  check: <path d="m5.5 12.5 4 4 9-9" />,
  more: <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth="3" />,
  lock: (
    <>
      <rect x="5.5" y="10.5" width="13" height="9" rx="2" />
      <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  out: <path d="M8 16 16 8M9 8h7v7" />,
  x: <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />,
  alert: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4.5M12 15.8v.1" />
    </>
  ),
  download: <path d="M12 4.5v10M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />,
};

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={((1.5 * 24) / size).toFixed(2)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flex: "none", display: "block" }}
    >
      {PATHS[name]}
    </svg>
  );
}

/** The Meridian mark from the landing page: currentColor rings, signal-yellow tick. */
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="20 20 242 234" width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <path strokeWidth="25" d="M196.5 34.5H109.5A75 75 0 0 0 34.5 109.5V163.5A75 75 0 0 0 109.5 238.5H172A75 75 0 0 0 247 163.5V102.5" />
        <path strokeWidth="19.5" d="M175 84H107.5A34 34 0 0 0 73.5 118V167.5A34 34 0 0 0 107.5 201.5H168A34 34 0 0 0 202 167.5V112" />
        <path stroke="#f5e614" strokeWidth="22" d="M207.2 80.5L225.8 63.8" />
      </g>
    </svg>
  );
}
