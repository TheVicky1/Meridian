/**
 * Ordered dithering for the closing chronometer (SPEC §3.10), plus the
 * Greenwich clock labels used in the footer.
 */

/** 8×8 Bayer threshold matrix, row-major, values 0..63. */
export function bayer8(): number[] {
  // Recursive construction: M(2n) = [[4M, 4M+2], [4M+3, 4M+1]].
  let m = [0];
  let n = 1;
  while (n < 8) {
    const size = n * 2;
    const next = new Array<number>(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const base = 4 * m[(y % n) * n + (x % n)];
        const qx = x < n ? 0 : 1;
        const qy = y < n ? 0 : 1;
        const add = qy === 0 ? (qx === 0 ? 0 : 2) : qx === 0 ? 3 : 1;
        next[y * size + x] = base + add;
      }
    }
    m = next;
    n = size;
  }
  return m;
}

const BAYER8 = bayer8();

/** ImageData-shaped input, so the pure function runs without a DOM. */
export type PixelSource = {
  data: ArrayLike<number>;
  width: number;
  height: number;
};

/** Dot field: the first `count` entries of each array are used. */
export type DotField = {
  count: number;
  /** Cell centres, in source pixels. */
  x: Float32Array;
  y: Float32Array;
  /** Cell luminance 0..1 (alpha-weighted). */
  lum: Float32Array;
  /** 1 where the cell is signal yellow (the meridian). */
  signal: Uint8Array;
};

/**
 * Ordered-dither an image into a dot field. Each full `cell`×`cell` block is
 * averaged; it becomes a dot when its luminance beats the matrix threshold
 * (m + 0.5) / size² for its position. `matrix` must be square (default Bayer 8×8).
 */
export function ditherToDots(
  image: PixelSource,
  cell = 4,
  matrix: ArrayLike<number> = BAYER8,
): DotField {
  const { data, width, height } = image;
  const cols = Math.floor(width / cell);
  const rows = Math.floor(height / cell);
  const n = Math.round(Math.sqrt(matrix.length));
  const levels = n * n;
  const cap = cols * rows;
  const out: DotField = {
    count: 0,
    x: new Float32Array(cap),
    y: new Float32Array(cap),
    lum: new Float32Array(cap),
    signal: new Uint8Array(cap),
  };
  const px = cell * cell;
  const half = cell / 2;
  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let yy = 0; yy < cell; yy++) {
        let i = ((gy * cell + yy) * width + gx * cell) * 4;
        for (let xx = 0; xx < cell; xx++, i += 4) {
          const al = data[i + 3];
          // Premultiply so transparent pixels contribute no light.
          r += data[i] * al;
          g += data[i + 1] * al;
          b += data[i + 2] * al;
          a += al;
        }
      }
      if (a === 0) continue;
      const k = 1 / (px * 255 * 255);
      const R = r * k;
      const G = g * k;
      const B = b * k;
      const lum = 0.2126 * R + 0.7152 * G + 0.0722 * B;
      const t = (matrix[(gy % n) * n + (gx % n)] + 0.5) / levels;
      if (lum <= t) continue;
      const j = out.count++;
      out.x[j] = gx * cell + half;
      out.y[j] = gy * cell + half;
      out.lum[j] = lum > 1 ? 1 : lum;
      // Yellow: red and green high together, blue far below both.
      out.signal[j] = R > 0.3 && G > 0.85 * R && B < 0.35 * R ? 1 : 0;
    }
  }
  return out;
}

const pad = (v: number) => String(v).padStart(2, "0");

/**
 * Rec. 601 greyscale of RGBA pixels, in place (alpha kept). The fallback for
 * `ctx.filter = "grayscale(1)"` where canvas filters are unsupported.
 */
export function greyscaleInPlace(px: Uint8ClampedArray): void {
  for (let i = 0; i < px.length; i += 4) {
    const y = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = px[i + 1] = px[i + 2] = y;
  }
}

/** UTC wall time as `HH:MM:SS`. */
export function formatUtc(date: Date): string {
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

/** Magnitude of an angle as `D° MM′ SS″` (rounded to the nearest second). */
export function formatDms(deg: number): string {
  const total = Math.round(Math.abs(deg) * 3600);
  const d = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${d}° ${pad(m)}′ ${pad(s)}″`;
}

/** The Greenwich reference: longitude zero. */
export function greenwichLabel(): string {
  return formatDms(0);
}
