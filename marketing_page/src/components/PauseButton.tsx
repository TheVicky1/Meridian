"use client";

/** Pause/play toggle for an animated canvas (16px icon, 40px hit area). */
export default function PauseButton({
  label,
  paused,
  onToggle,
  className = "",
}: {
  /** What it controls, e.g. "globe animation" → "Pause globe animation" / "Resume globe animation". */
  label: string;
  paused: boolean;
  onToggle: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`${paused ? "Resume" : "Pause"} ${label}`}
      className={`inline-flex h-10 w-10 items-center justify-center rounded-full text-fog transition-colors duration-300 hover:text-paper ${className}`}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
        {paused ? (
          <path d="M4.5 2.75v10.5L13 8z" />
        ) : (
          <>
            <rect x="4" y="3" width="2.5" height="10" rx="0.5" />
            <rect x="9.5" y="3" width="2.5" height="10" rx="0.5" />
          </>
        )}
      </svg>
    </button>
  );
}
