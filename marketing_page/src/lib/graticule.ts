/**
 * Geometry for the hero "Transit" globe: a graticule (meridians + parallels)
 * sampled as dots, rotated about a tilted axis and projected to screen.
 * Angles in degrees unless a name says `Rad`.
 */

export type Rng = () => number;
export type Vec3 = { x: number; y: number; z: number };
export type Projected = { x: number; y: number; depth: number };
export type GraticulePoint = {
  lon: number;
  lat: number;
  kind: "meridian" | "parallel";
  lineIndex: number;
};

const DEG = Math.PI / 180;

/** Earth's axial tilt. */
export const AXIAL_TILT_RAD = 23.4 * DEG;

/** 7 parallels: -67.5 .. 67.5 in 22.5 steps. */
export const DEFAULT_PARALLELS = [-67.5, -45, -22.5, 0, 22.5, 45, 67.5];

/** Meridian dots stop short of the poles so 24 converging lines don't blow out. */
export const MERIDIAN_LAT_LIMIT = 81;

/** Small, fast, seeded PRNG returning [0, 1). */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Sample `n` dots on a graticule. ~`meridianShare` of them lie on `meridians`
 * evenly spaced longitude lines; the rest on `parallels`, apportioned by
 * circumference so every line has the same dot spacing. Positions along a line
 * are stratified (even, with jitter) so lines read crisp, not clumpy.
 */
export function sampleGraticule(
  n: number,
  {
    meridians = 24,
    parallels = DEFAULT_PARALLELS,
    meridianShare = 0.85,
    rng,
  }: {
    meridians?: number;
    parallels?: number[];
    meridianShare?: number;
    rng: Rng;
  },
): GraticulePoint[] {
  const out: GraticulePoint[] = [];
  const nMer = Math.round(n * meridianShare);
  const step = 360 / meridians;

  // Meridians: dot i goes to line i % meridians; stratified latitude per line.
  const perLine = new Array<number>(meridians).fill(0);
  for (let i = 0; i < nMer; i++) perLine[i % meridians]++;
  for (let line = 0; line < meridians; line++) {
    const c = perLine[line];
    for (let k = 0; k < c; k++) {
      const u = (k + rng()) / c;
      out.push({
        lon: line * step,
        lat: -MERIDIAN_LAT_LIMIT + u * 2 * MERIDIAN_LAT_LIMIT,
        kind: "meridian",
        lineIndex: line,
      });
    }
  }

  // Parallels: largest-remainder apportionment by cos(lat).
  const nPar = n - nMer;
  if (nPar > 0 && parallels.length > 0) {
    const w = parallels.map((lat) => Math.cos(lat * DEG));
    const sum = w.reduce((a, b) => a + b, 0);
    const exact = w.map((v) => (v / sum) * nPar);
    const counts = exact.map(Math.floor);
    let left = nPar - counts.reduce((a, b) => a + b, 0);
    const order = exact
      .map((v, i) => [v - Math.floor(v), i] as const)
      .sort((a, b) => b[0] - a[0]);
    for (let j = 0; left > 0; j = (j + 1) % order.length, left--) counts[order[j][1]]++;
    const offset = rng() * 360;
    parallels.forEach((lat, line) => {
      const c = counts[line];
      for (let k = 0; k < c; k++) {
        const lon = (offset + ((k + rng()) / c) * 360) % 360;
        out.push({ lon, lat, kind: "parallel", lineIndex: line });
      }
    });
  }
  return out;
}

/** Unit-sphere point: y up, z toward the viewer, lon 0 facing the viewer, lon 90 to the right. */
export function toCartesian(lon: number, lat: number, out: Vec3 = { x: 0, y: 0, z: 0 }): Vec3 {
  const cl = Math.cos(lat * DEG);
  out.x = cl * Math.sin(lon * DEG);
  out.y = Math.sin(lat * DEG);
  out.z = cl * Math.cos(lon * DEG);
  return out;
}

/**
 * Spin about the planet's own (y) axis, then tip the north pole toward the
 * viewer by `tiltRad` (default: Earth's 23.4deg). The pole stays on the
 * vertical through the centre, as the celestial pole lies on an observer's
 * meridian, so each meridian lines up with the fixed transit arc as it passes.
 * `leanRad` optionally leans the axis sideways in the screen plane.
 * Writes into `out` if given (no allocation in hot loops).
 */
export function rotate(
  p: Vec3,
  spinRad: number,
  tiltRad: number = AXIAL_TILT_RAD,
  leanRad = 0,
  out: Vec3 = { x: 0, y: 0, z: 0 },
): Vec3 {
  const cs = Math.cos(spinRad);
  const ss = Math.sin(spinRad);
  const x0 = p.x * cs + p.z * ss;
  const z0 = -p.x * ss + p.z * cs;
  const y0 = p.y;
  const ct = Math.cos(tiltRad);
  const st = Math.sin(tiltRad);
  const y1 = y0 * ct - z0 * st;
  const z1 = y0 * st + z0 * ct;
  const cl = Math.cos(leanRad);
  const sl = Math.sin(leanRad);
  out.x = x0 * cl + y1 * sl;
  out.y = -x0 * sl + y1 * cl;
  out.z = z1;
  return out;
}

/**
 * Perspective-project a unit-sphere point. `perspective` is the camera
 * distance in radii. depth: 0 = back pole, 1 = front pole (clamped).
 */
export function project(
  p: Vec3,
  cx: number,
  cy: number,
  R: number,
  perspective: number,
  out: Projected = { x: 0, y: 0, depth: 0 },
): Projected {
  const s = perspective / (perspective - p.z);
  out.x = cx + p.x * R * s;
  out.y = cy - p.y * R * s;
  out.depth = Math.min(1, Math.max(0, (p.z + 1) / 2));
  return out;
}

/** 3D gaussian cloud point (Box–Muller), sigma in sphere radii. */
export function gaussianNoiseHome(rng: Rng, sigma: number): Vec3 {
  const g = () => {
    const u = 1 - rng();
    const v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  return { x: g() * sigma, y: g() * sigma, z: g() * sigma };
}
