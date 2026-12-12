import type { CSSProperties, ReactNode, Ref } from "react";
import Plate, { HALF, THICKNESS } from "./Plate";

/** Viewbox for a single plate (mobile list thumbnail). */
const THUMB_W = 2 * 140;
const THUMB_VB = `${-THUMB_W / 2} ${-HALF - 6} ${THUMB_W} ${2 * HALF + THICKNESS + 12}`;

/**
 * One layer callout: number (mono), name, one line. Real DOM text. On desktop
 * it is positioned beside its plate (CSS, driven by --y/--o); on mobile it is a
 * list row with the plate drawing beside it.
 */
export default function Callout({
  index,
  name,
  line,
  side,
  drawing,
  itemRef,
  style,
}: {
  index: number;
  name: string;
  line: string;
  side: "left" | "right";
  drawing: ReactNode;
  itemRef?: Ref<HTMLLIElement>;
  /** Initial --y/--o (the exploded state) so the first paint matches the plates. */
  style?: CSSProperties;
}) {
  return (
    <li ref={itemRef} data-side={side} className="layers-callout" style={style}>
      <svg
        viewBox={THUMB_VB}
        className="layers-thumb"
        aria-hidden="true"
        focusable="false"
      >
        <Plate>{drawing}</Plate>
      </svg>
      <div>
        <h3 className="flex items-baseline gap-2.5 text-[17px] leading-[24px] font-semibold">
          <span className="font-mono text-[12px] font-normal text-fog">{index}</span>
          <span>{name}</span>
        </h3>
        <p className="mt-1.5 text-[15px] leading-[1.5] text-fog">{line}</p>
      </div>
    </li>
  );
}
