import { hash } from './hash';

/*
 * Photoshop's Stylize › Extrude: the picture cut into square tiles, each
 * pushed out toward a viewer above its middle as a block (its face the
 * tile, or the tile's color) or a pyramid, so tiles further out lean out
 * further and show the sides that face the middle. How high each one
 * rises is random, or follows its light. Pure, on RGBA levels (0–255):
 * bytes, or floats that are not rounded (the GPU engine's bridge).
 */

type Levels = Uint8ClampedArray | Float32Array;
type Picture<T extends Levels> = { data: T; width: number; height: number };
type Rgb = [number, number, number];
type Point = { x: number; y: number };

export const EXTRUDE_TYPES = ['blocks', 'pyramids'] as const;
export const EXTRUDE_DEPTHS = ['random', 'level'] as const;

export type ExtrudeSettings = {
  type: (typeof EXTRUDE_TYPES)[number];
  /** A tile's side, in pixels. */
  size: number;
  /** How high the highest tile rises, in pixels. */
  depth: number;
  depthBy: (typeof EXTRUDE_DEPTHS)[number];
  /** Blocks' faces in the tile's one color, not the tile. */
  solid: boolean;
  /** Tiles the edge cuts stay flat. */
  maskIncomplete: boolean;
};

/** Fills the convex polygon `corners` with `paint(x, y)` (pixel centers inside). */
function fillPolygon(
  width: number,
  height: number,
  corners: readonly Point[],
  paint: (x: number, y: number, q: number) => void,
) {
  const top = Math.max(0, Math.floor(Math.min(...corners.map((p) => p.y))));
  const bottom = Math.min(
    height - 1,
    Math.ceil(Math.max(...corners.map((p) => p.y))),
  );
  for (let y = top; y <= bottom; y++) {
    const cy = y + 0.5;
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    for (let k = 0; k < corners.length; k++) {
      const a = corners[k];
      const b = corners[(k + 1) % corners.length];
      if ((a.y <= cy && b.y > cy) || (b.y <= cy && a.y > cy)) {
        const x = a.x + ((cy - a.y) / (b.y - a.y)) * (b.x - a.x);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    if (left > right) continue;
    const from = Math.max(0, Math.ceil(left - 0.5));
    const to = Math.min(width - 1, Math.floor(right - 0.5));
    for (let x = from; x <= to; x++) paint(x, y, (y * width + x) * 4);
  }
}

/** `color` times `light`, into `out` at `q`. */
function put(out: Levels, q: number, color: Rgb, light: number) {
  out[q] = color[0] * light;
  out[q + 1] = color[1] * light;
  out[q + 2] = color[2] * light;
}

export function extrude<T extends Levels>(
  p: Picture<T>,
  s: ExtrudeSettings,
): T {
  const { data, width, height } = p;
  const out = data.slice() as T;
  const size = Math.max(2, Math.round(s.size));
  const cx = width / 2;
  const cy = height / 2;
  // The viewer's distance above the picture: tiles rise toward it.
  const eye = Math.max(width, height) * 1.5;
  /** Where a point (x, y) at height `h` shows. */
  const raise = (x: number, y: number, h: number): Point => {
    const k = eye / Math.max(1, eye - h);
    return { x: cx + (x - cx) * k, y: cy + (y - cy) * k };
  };
  type Tile = {
    x: number;
    y: number;
    w: number;
    h: number;
    color: Rgb;
    rise: number;
  };
  const tiles: Tile[] = [];
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      const w = Math.min(size, width - x);
      const h = Math.min(size, height - y);
      if (s.maskIncomplete && (w < size || h < size)) continue;
      const sum = [0, 0, 0];
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
          const q = (j * width + i) * 4;
          sum[0] += data[q];
          sum[1] += data[q + 1];
          sum[2] += data[q + 2];
        }
      }
      const n = w * h;
      const color: Rgb = [sum[0] / n, sum[1] / n, sum[2] / n];
      const share =
        s.depthBy === 'level'
          ? (0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2]) / 255
          : hash(x / size, y / size, 51);
      tiles.push({ x, y, w, h, color, rise: s.depth * share });
    }
  }
  // Lower tiles first, then further from the middle: higher, nearer ones cover them.
  tiles.sort(
    (a, b) =>
      a.rise - b.rise ||
      Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy) -
        Math.hypot(a.x + a.w / 2 - cx, a.y + a.h / 2 - cy),
  );
  const source = data.slice();
  for (const tile of tiles) {
    const { x, y, w, h, color, rise } = tile;
    const base = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    const fill = (corners: Point[], light: number) =>
      fillPolygon(width, height, corners, (_x, _y, q) =>
        put(out, q, color, light),
      );
    if (s.type === 'pyramids') {
      const apex = raise(x + w / 2, y + h / 2, rise);
      // Light from the upper left: faces toward it lighter.
      const lights = [1.15, 0.75, 0.6, 1];
      for (let k = 0; k < 4; k++) {
        fill([base[k], base[(k + 1) % 4], apex], lights[k]);
      }
      continue;
    }
    const front = base.map((corner) => raise(corner.x, corner.y, rise));
    // The sides between base and front: each a quad, shaded by the way it faces.
    const sides = [0.85, 0.65, 0.55, 0.75];
    for (let k = 0; k < 4; k++) {
      const next = (k + 1) % 4;
      fill([base[k], base[next], front[next], front[k]], sides[k]);
    }
    const [a, , c] = front;
    fillPolygon(width, height, front, (px, py, q) => {
      if (s.solid) return put(out, q, color, 1);
      // The tile, stretched to its raised face.
      const u = Math.min(
        w - 1,
        Math.max(0, Math.floor(((px + 0.5 - a.x) / (c.x - a.x)) * w)),
      );
      const v = Math.min(
        h - 1,
        Math.max(0, Math.floor(((py + 0.5 - a.y) / (c.y - a.y)) * h)),
      );
      const from = ((y + v) * width + x + u) * 4;
      out[q] = source[from];
      out[q + 1] = source[from + 1];
      out[q + 2] = source[from + 2];
    });
  }
  return out;
}
