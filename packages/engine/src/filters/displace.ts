/*
 * Photoshop's Distort › Displace and Shear and Other › Offset: pixels moved by a
 * map's light (the red channel across, the green down; 128 stays, as
 * Photoshop reads a displacement map: at 100 % scale a channel's end moves
 * 128 pixels) or all by one amount, the places left uncovered taken from
 * around the edge (wrap), the edge pixels held (repeat) or left clear.
 * Pure, on RGBA bytes; bilinear reads.
 */

type Picture = {
  data: Uint8ClampedArray | Float32Array;
  width: number;
  height: number;
};

export const DISPLACE_EDGES = ['wrap', 'repeat'] as const;
export const OFFSET_EDGES = ['wrap', 'repeat', 'transparent'] as const;
export type EdgeMode = (typeof OFFSET_EDGES)[number];

/** `value` brought into 0–`size` by the edge mode; -1 when outside and clear. */
function fold(value: number, size: number, edge: EdgeMode): number {
  if (value >= 0 && value <= size - 1) return value;
  if (edge === 'wrap') return ((value % size) + size) % size;
  if (edge === 'repeat') return Math.min(size - 1, Math.max(0, value));
  return -1;
}

/** RGBA at (x, y), between pixels, into `out` at `q`. */
function read(
  p: Picture,
  x: number,
  y: number,
  edge: EdgeMode,
  out: Uint8ClampedArray | Float32Array,
  q: number,
) {
  const fx = fold(x, p.width, edge);
  const fy = fold(y, p.height, edge);
  if (fx < 0 || fy < 0) {
    out[q] = out[q + 1] = out[q + 2] = out[q + 3] = 0;
    return;
  }
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 =
    edge === 'wrap' ? (x0 + 1) % p.width : Math.min(p.width - 1, x0 + 1);
  const y1 =
    edge === 'wrap' ? (y0 + 1) % p.height : Math.min(p.height - 1, y0 + 1);
  const ax = fx - x0;
  const ay = fy - y0;
  const a = (y0 * p.width + x0) * 4;
  const b = (y0 * p.width + x1) * 4;
  const c = (y1 * p.width + x0) * 4;
  const d = (y1 * p.width + x1) * 4;
  for (let k = 0; k < 4; k++) {
    const top = p.data[a + k] + (p.data[b + k] - p.data[a + k]) * ax;
    const bottom = p.data[c + k] + (p.data[d + k] - p.data[c + k]) * ax;
    out[q + k] = top + (bottom - top) * ay;
  }
}

/**
 * `p` displaced by `map` (the same size): each pixel read from where the
 * map's red (across) and green (down) send it, `horizontal` and
 * `vertical` % of Photoshop's scale, times `scale` (a smaller copy's).
 * Bytes, or floats (0–255) where nothing is to be rounded.
 */
export function displace<T extends Picture['data']>(
  p: Picture & { data: T },
  map: Picture,
  horizontal: number,
  vertical: number,
  edge: 'wrap' | 'repeat',
  scale = 1,
): T {
  const out = (
    p.data instanceof Float32Array
      ? new Float32Array(p.data.length)
      : new Uint8ClampedArray(p.data.length)
  ) as T;
  const kx = (horizontal / 100) * scale;
  const ky = (vertical / 100) * scale;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      read(
        p,
        x + (map.data[q] - 128) * kx,
        y + (map.data[q + 1] - 128) * ky,
        edge,
        out,
        q,
      );
    }
  }
  return out;
}

/** Every pixel moved `dx`, `dy` pixels; what is left uncovered by `edge`. */
export function offsetPixels(
  p: Picture,
  dx: number,
  dy: number,
  edge: EdgeMode,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      read(p, x - dx, y - dy, edge, out, (y * p.width + x) * 4);
    }
  }
  return out;
}

/**
 * How far Shear moves each row across, in pixels of a `width` wide
 * picture: the parabola through `top`, `middle` and `bottom` (% of the
 * width), `t` 0 at the top to 1 at the bottom.
 */
export function shearCurve(
  top: number,
  middle: number,
  bottom: number,
  width: number,
): (t: number) => number {
  const [a, b, c] = [top, middle, bottom].map((share) => (share / 100) * width);
  return (t) =>
    a * (2 * t - 1) * (t - 1) + b * 4 * t * (1 - t) + c * t * (2 * t - 1);
}

/**
 * Each row moved across by `across(t)` pixels, `t` 0 at the top to 1 at
 * the bottom, as Shear bends a picture along a curve.
 */
export function shearPixels(
  p: Picture,
  across: (t: number) => number,
  edge: EdgeMode,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
  for (let y = 0; y < p.height; y++) {
    const dx = across(p.height > 1 ? y / (p.height - 1) : 0);
    for (let x = 0; x < p.width; x++) {
      read(p, x - dx, y, edge, out, (y * p.width + x) * 4);
    }
  }
  return out;
}

/** A kernel from text: 9 or 25 numbers (3 × 3, 5 × 5); null otherwise. */
export function readKernel(text: string): number[] | null {
  const numbers = text
    .split(/[\s,;]+/)
    .filter(Boolean)
    .map(Number);
  if (numbers.some((n) => !Number.isFinite(n))) return null;
  return numbers.length === 9 || numbers.length === 25 ? numbers : null;
}

/**
 * Photoshop's Other › Custom: each channel the kernel's weighted sum of
 * the pixels round it (edges held), divided by `scale`, plus `offset`.
 */
export function convolve(
  p: Picture,
  kernel: readonly number[],
  scale: number,
  offset: number,
): Uint8ClampedArray {
  return convolveInto(p, kernel, scale, offset, Uint8ClampedArray.from(p.data));
}

/**
 * `convolve` written into `out` (a copy of the picture's values: its alpha
 * stays), each value as `out` keeps it: bytes round and clip, floats
 * (levels, 0–255) keep all of it, as the GPU engine does.
 */
export function convolveInto<T extends { [index: number]: number }>(
  p: Picture,
  kernel: readonly number[],
  scale: number,
  offset: number,
  out: T,
): T {
  const side = Math.round(Math.sqrt(kernel.length));
  const r = (side - 1) / 2;
  const divide = scale || 1;
  for (let y = 0; y < p.height; y++) {
    for (let x = 0; x < p.width; x++) {
      const q = (y * p.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        let sum = 0;
        for (let j = -r; j <= r; j++) {
          const yy = Math.min(p.height - 1, Math.max(0, y + j));
          for (let i = -r; i <= r; i++) {
            const xx = Math.min(p.width - 1, Math.max(0, x + i));
            sum +=
              kernel[(j + r) * side + (i + r)] *
              p.data[(yy * p.width + xx) * 4 + c];
          }
        }
        out[q + c] = sum / divide + offset;
      }
    }
  }
  return out;
}
