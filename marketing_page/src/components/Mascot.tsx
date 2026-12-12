/**
 * Meridian Mascot: geometric node-and-circuit emblem representing deterministic
 * agent action traces (squares, circular nodes, and connecting telemetry paths)
 * with a signal-yellow anomaly/drift node.
 */
export default function Mascot({
  size = 28,
  className = "",
  title = "Meridian Mascot",
}: {
  size?: number;
  className?: string;
  title?: string;
}) {
  return (
    <svg
      viewBox="0 0 40 40"
      width={size}
      height={size}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {/* Connecting telemetry traces */}
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M10 14V20H15" />
        <path d="M19 11V17" />
        <path d="M29 14V20H24" />
        <path d="M13 24L18 29" />
        <path d="M26 24V29" />
        <path d="M19 21V26" />
      </g>

      {/* Rounded-square action nodes */}
      <g fill="currentColor">
        <rect x="15.5" y="4.5" width="7" height="7" rx="1.5" />
        <rect x="6.5" y="10.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="6.5" y="18.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="26" y="18.5" width="6.5" height="6.5" rx="1.5" />
        <rect x="19" y="27.5" width="7.5" height="7.5" rx="1.6" />
      </g>

      {/* Circular state nodes */}
      <g fill="currentColor">
        <circle cx="19" cy="18.5" r="2.6" />
        <circle cx="14.5" cy="30.5" r="3.1" />
      </g>

      {/* Meridian signal-yellow drift node */}
      <circle cx="29" cy="11.5" r="3.6" fill="var(--color-signal)" />
    </svg>
  );
}
