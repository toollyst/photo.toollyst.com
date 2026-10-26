import { hash } from './hash';

/*
 * Photoshop's Stylize › Extrude: the picture cut into square tiles, each
 * pushed out toward a viewer above its middle as a block (its face the
 * tile, or the tile's color) or a pyramid, so tiles further out lean out
 * further and show the sides that face the middle. How high each one
 * rises is random, or follows its light. Pure, on RGBA levels (0–255):
 * bytes, or floats that are not rounded. What every pixel ends up showing
 * is worked out once, in doubles, as a map (`extrudeMap`), and painted
 * from it: here (`extrude`), or by the GPU engine from the picture's
 * floats (`layers/stylize/gpu.ts`), so both paint the same pixels.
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

/**
 * How light each painted face is, the tile's color times one of these: a
 * face toward the viewer, then pyramids' and blocks' sides lit from the
 * upper left.
 */
export const EXTRUDE_LIGHTS = [1, 1.15, 0.75, 0.6, 0.85, 0.65, 0.55] as const;
/** Pyramids' four faces (top, right, bottom, left), as `EXTRUDE_LIGHTS` indices. */
const PYRAMID_LIGHTS = [1, 2, 3, 0];
/** Blocks' four sides (top, right, bottom, left), as `EXTRUDE_LIGHTS` indices. */
const SIDE_LIGHTS = [4, 5, 6, 2];

/** A pixel the map leaves as it is. */
export const EXTRUDE_KEPT = 0;
/** A pixel painted in a tile's color: this bit, the light's index from bit 28, the tile's index below. */
export const EXTRUDE_COLOR = 0x80000000;

/** What `extrudeMap` works out. */
export type ExtrudeMap = {
  /**
   * What each pixel shows, row by row: `EXTRUDE_KEPT`; a face's pixel,
   * the index of the picture's pixel it shows plus 1; or a tile's color
   * times a light (`EXTRUDE_COLOR`).
   */
  map: Uint32Array;
  /** Each tile's mean color (levels), by its index: the grid of tiles row by row, `columns` across. */
  colors: (Rgb | undefined)[];
  columns: number;
  rows: number;
};

/** Fills the convex polygon `corners` (pixel centers inside) with `code`. */
function fillPolygon(
  map: Uint32Array,
  width: number,
  height: number,
  corners: readonly Point[],
  code: number,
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
    if (to >= from) map.fill(code, y * width + from, y * width + to + 1);
  }
}

/**
 * Extrude worked out on a `width` × `height` picture whose tiles' mean
 * colors are `colorOf` (levels, each a sum taken row by row and divided,
 * in doubles): the tiles painted one over another, lower first.
 */
export function extrudeMap(
  width: number,
  height: number,
  s: ExtrudeSettings,
  colorOf: (x: number, y: number, w: number, h: number) => Rgb,
): ExtrudeMap {
  const size = Math.max(2, Math.round(s.size));
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const map = new Uint32Array(width * height);
  const colors: (Rgb | undefined)[] = new Array(columns * rows);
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
    index: number;
    rise: number;
  };
  const tiles: Tile[] = [];
  for (let y = 0; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      const w = Math.min(size, width - x);
      const h = Math.min(size, height - y);
      if (s.maskIncomplete && (w < size || h < size)) continue;
      const color = colorOf(x, y, w, h);
      const share =
        s.depthBy === 'level'
          ? (0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2]) / 255
          : hash(x / size, y / size, 51);
      const index = (y / size) * columns + x / size;
      colors[index] = color;
      tiles.push({ x, y, w, h, index, rise: s.depth * share });
    }
  }
  // Lower tiles first, then further from the middle: higher, nearer ones cover them.
  tiles.sort(
    (a, b) =>
      a.rise - b.rise ||
      Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy) -
        Math.hypot(a.x + a.w / 2 - cx, a.y + a.h / 2 - cy),
  );
  for (const { x, y, w, h, index, rise } of tiles) {
    const base = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    const fill = (corners: Point[], light: number) =>
      fillPolygon(
        map,
        width,
        height,
        corners,
        (EXTRUDE_COLOR | (light << 28) | index) >>> 0,
      );
    if (s.type === 'pyramids') {
      const apex = raise(x + w / 2, y + h / 2, rise);
      for (let k = 0; k < 4; k++) {
        fill([base[k], base[(k + 1) % 4], apex], PYRAMID_LIGHTS[k]);
      }
      continue;
    }
    const front = base.map((corner) => raise(corner.x, corner.y, rise));
    // The sides between base and front: each a quad, shaded by the way it faces.
    for (let k = 0; k < 4; k++) {
      const next = (k + 1) % 4;
      fill([base[k], base[next], front[next], front[k]], SIDE_LIGHTS[k]);
    }
    if (s.solid) {
      fill(front, 0);
      continue;
    }
    // The tile, stretched to its raised face: an upright rectangle (the
    // raise scales about the middle), so the pixels it covers are the
    // scanline's, each column's u and each row's v worked out once.
    const [a, , c] = front;
    const left = Math.max(0, Math.ceil(a.x - 0.5));
    const right = Math.min(width - 1, Math.floor(c.x - 0.5));
    const top = Math.max(0, Math.floor(a.y));
    const bottom = Math.min(height - 1, Math.ceil(c.y));
    if (right < left) continue;
    const us = new Int32Array(right - left + 1);
    for (let px = left; px <= right; px++) {
      us[px - left] = Math.min(
        w - 1,
        Math.max(0, Math.floor(((px + 0.5 - a.x) / (c.x - a.x)) * w)),
      );
    }
    for (let py = top; py <= bottom; py++) {
      const cy = py + 0.5;
      if (!(cy >= a.y && cy < c.y)) continue;
      const v = Math.min(
        h - 1,
        Math.max(0, Math.floor(((py + 0.5 - a.y) / (c.y - a.y)) * h)),
      );
      // A face's pixel + 1: the picture's row y + v from column x.
      const from = (y + v) * width + x + 1;
      const row = py * width;
      for (let px = left; px <= right; px++) {
        map[row + px] = from + us[px - left];
      }
    }
  }
  return { map, colors, columns, rows };
}

/** Each tile's mean color: its levels summed row by row, in doubles. */
const meansOf =
  (data: Levels, width: number) =>
  (x: number, y: number, w: number, h: number): Rgb => {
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
    return [sum[0] / n, sum[1] / n, sum[2] / n];
  };

export function extrude<T extends Levels>(
  p: Picture<T>,
  s: ExtrudeSettings,
): T {
  const { data, width, height } = p;
  const out = data.slice() as T;
  const { map, colors } = extrudeMap(width, height, s, meansOf(data, width));
  for (let at = 0; at < map.length; at++) {
    const code = map[at];
    if (code === EXTRUDE_KEPT) continue;
    const q = at * 4;
    if (code >= EXTRUDE_COLOR) {
      const color = colors[code & 0x0fffffff] as Rgb;
      const k = EXTRUDE_LIGHTS[(code >>> 28) & 7];
      out[q] = color[0] * k;
      out[q + 1] = color[1] * k;
      out[q + 2] = color[2] * k;
      continue;
    }
    const f = (code - 1) * 4;
    out[q] = data[f];
    out[q + 1] = data[f + 1];
    out[q + 2] = data[f + 2];
  }
  return out;
}
