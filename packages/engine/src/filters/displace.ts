/*
 * Photoshop's Distort › Displace and Other › Offset: pixels moved by a
 * map's light (the red channel across, the green down; 128 stays, as
 * Photoshop reads a displacement map: at 100 % scale a channel's end moves
 * 128 pixels) or all by one amount, the places left uncovered taken from
 * around the edge (wrap), the edge pixels held (repeat) or left clear.
 * Pure, on RGBA bytes; bilinear reads.
 */

type Picture = { data: Uint8ClampedArray; width: number; height: number };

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
  out: Uint8ClampedArray,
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
 */
export function displace(
  p: Picture,
  map: Picture,
  horizontal: number,
  vertical: number,
  edge: 'wrap' | 'repeat',
  scale = 1,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(p.data.length);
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
