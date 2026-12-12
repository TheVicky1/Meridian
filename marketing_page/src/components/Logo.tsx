/**
 * Meridian logo, traced from `assets/meridian-logo.png` (1024×273 source px).
 * Mark: two nested, open rounded-square strokes plus the diagonal signal pill.
 * Wordmark: monoline "meridian" built from the same round-capped strokes.
 * Strokes use `currentColor` so the logo follows the surrounding theme.
 */

const MARK_VIEWBOX = "20 20 242 234";
const FULL_VIEWBOX = "20 20 985 234";
/** Tight box around the wordmark strokes alone (round caps included). */
export const WORDMARK_VIEWBOX = "315 51 688 127";

function Mark() {
  return (
    <g fill="none" stroke="currentColor" strokeLinecap="round">
      {/* outer open square */}
      <path
        strokeWidth={25}
        d="M196.5 34.5H109.5A75 75 0 0 0 34.5 109.5V163.5A75 75 0 0 0 109.5 238.5H172A75 75 0 0 0 247 163.5V102.5"
      />
      {/* inner open square */}
      <path
        strokeWidth={19.5}
        d="M175 84H107.5A34 34 0 0 0 73.5 118V167.5A34 34 0 0 0 107.5 201.5H168A34 34 0 0 0 202 167.5V112"
      />
      {/* the signal pill */}
      <path
        stroke="var(--color-signal)"
        strokeWidth={22}
        d="M207.2 80.5L225.8 63.8"
      />
    </g>
  );
}

/** The "meridian" letters as an SVG group (reused by the footer's giant wordmark). */
export function Wordmark() {
  return (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth={22}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* m */}
      <path d="M326.5 166V128.5A29.5 29.5 0 0 1 385.5 128.5V166M385.5 128.5A29.25 29.25 0 0 1 444 128.5V166" />
      {/* e */}
      <path d="M478 135H545A33.5 33.5 0 1 0 537 156" />
      {/* r */}
      <path d="M579 166V104M579 132A33 33 0 0 1 612 99" />
      {/* i */}
      <path d="M647 166V104" />
      {/* d */}
      <circle cx={716.5} cy={134.5} r={35.5} />
      <path d="M751.5 63V166" />
      {/* i */}
      <path d="M789 166V104" />
      {/* a */}
      <circle cx={859} cy={134.5} r={35.5} />
      <path d="M894 104V166" />
      {/* n */}
      <path d="M930 166V129.5A30.5 30.5 0 0 1 991 129.5V166" />
      {/* i dots */}
      <g fill="currentColor" stroke="none">
        <circle cx={647} cy={65} r={13} />
        <circle cx={789.5} cy={65} r={13} />
      </g>
    </g>
  );
}

export default function Logo({
  size = 26,
  showMark = true,
  showWordmark = true,
  className = "",
  title = "Meridian",
}: {
  /** Rendered height in px. */
  size?: number;
  showMark?: boolean;
  showWordmark?: boolean;
  className?: string;
  /** Accessible name; pass "" when a visible label already names the link. */
  title?: string;
}) {
  const viewBox =
    showMark && showWordmark
      ? FULL_VIEWBOX
      : showWordmark
        ? WORDMARK_VIEWBOX
        : MARK_VIEWBOX;
  const [, , w, h] = viewBox.split(" ").map(Number);
  return (
    <svg
      viewBox={viewBox}
      height={size}
      width={(size * w) / h}
      className={className}
      role={title ? "img" : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
    >
      {showMark && <Mark />}
      {showWordmark && <Wordmark />}
    </svg>
  );
}
