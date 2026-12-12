import { DRIFT, FOG, LINE, NIGHT } from "../Plate";

const IN_X = -64;
const PIVOT: [number, number] = [-30, 12];
const PRIMARY = -8;
const BACKUP = 32;
const CONTACT_X = -6;
const END_X = 52;

/** Layer 5 — two routes and a breaker switched to the backup route. */
export default function AutoProtect() {
  return (
    <>
      <line x1={IN_X} y1={PIVOT[1]} x2={PIVOT[0]} y2={PIVOT[1]} stroke={LINE} strokeWidth={1.25} />
      {/* Primary route: open, carrying the drift that tripped the breaker. */}
      <line x1={CONTACT_X} y1={PRIMARY} x2={END_X} y2={PRIMARY} stroke={FOG} strokeWidth={1} strokeDasharray="3 2.5" />
      <circle cx={20} cy={PRIMARY} r={2.8} fill={DRIFT} />
      {/* Backup route: live. */}
      <line x1={CONTACT_X} y1={BACKUP} x2={END_X} y2={BACKUP} stroke={LINE} strokeWidth={1.25} />
      {/* Breaker lever, toggled onto the backup contact. */}
      <line x1={PIVOT[0]} y1={PIVOT[1]} x2={CONTACT_X - 1.5} y2={BACKUP - 1.2} stroke={LINE} strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={PIVOT[0]} cy={PIVOT[1]} r={2.6} fill={NIGHT} stroke={LINE} strokeWidth={1.1} />
      <circle cx={CONTACT_X} cy={PRIMARY} r={2.2} fill={NIGHT} stroke={LINE} strokeWidth={1} />
      <circle cx={CONTACT_X} cy={BACKUP} r={2.2} fill={LINE} stroke={LINE} strokeWidth={1} />
      <path
        d={`M${PIVOT[0] + 9},${PIVOT[1] - 6}A11,11 0 0 1 ${PIVOT[0] + 9},${PIVOT[1] + 6}`}
        fill="none"
        stroke={FOG}
        strokeWidth={0.7}
      />
      {[PRIMARY, BACKUP].map((y) => (
        <rect key={y} x={END_X} y={y - 6} width={12} height={12} rx={2} fill={NIGHT} stroke={LINE} strokeWidth={1.1} />
      ))}
      <circle cx={IN_X} cy={PIVOT[1]} r={2.2} fill={LINE} />
    </>
  );
}
