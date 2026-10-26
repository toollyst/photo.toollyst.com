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

/** A polygon's corners, `count` of them: x then y. */
type Corners = { xs: Float64Array; ys: Float64Array; count: number };

/** Fills the convex polygon `corners` (pixel centers inside) with `code`. */
function fillPolygon(
  map: Uint32Array,
  width: number,
  height: number,
  { xs, ys, count }: Corners,
  code: number,
) {
  let least = ys[0];
  let most = ys[0];
  for (let k = 1; k < count; k++) {
    least = Math.min(least, ys[k]);
    most = Math.max(most, ys[k]);
  }
  const top = Math.max(0, Math.floor(least));
  const bottom = Math.min(height - 1, Math.ceil(most));
  for (let y = top; y <= bottom; y++) {
    const cy = y + 0.5;
    let left = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    for (let k = 0; k < count; k++) {
      const next = k + 1 === count ? 0 : k + 1;
      const ax = xs[k];
      const ay = ys[k];
      const bx = xs[next];
      const by = ys[next];
      if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) {
        const x = ax + ((cy - ay) / (by - ay)) * (bx - ax);
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    if (left > right) continue;
    const from = Math.max(0, Math.ceil(left - 0.5));
    const to = Math.min(width - 1, Math.floor(right - 0.5));
    // Spans are short where blocks are small: a loop, not a call each.
    const row = y * width;
    if (to - from > 32) map.fill(code, row + from, row + to + 1);
    else for (let x = from; x <= to; x++) map[row + x] = code;
  }
}

/** A double's 64 bits as two words that sort as the numbers do (−0 as +0), or the other way round. */
function sortableWords(values: Float64Array, descending: boolean) {
  const words = new Uint32Array(values.length * 2);
  const bits = new Uint32Array(values.buffer, values.byteOffset, words.length);
  for (let i = 0; i < values.length; i++) {
    // Little-endian: the low word first.
    let lo = bits[i * 2];
    let hi = bits[i * 2 + 1];
    if (values[i] === 0) {
      lo = 0;
      hi = 0;
    }
    if (hi & 0x80000000) {
      hi = ~hi;
      lo = ~lo;
    } else hi |= 0x80000000;
    if (descending) {
      hi = ~hi;
      lo = ~lo;
    }
    words[i * 2] = lo >>> 0;
    words[i * 2 + 1] = hi >>> 0;
  }
  return words;
}

/**
 * The tiles in the order they are painted: by `rise`, lowest first, then
 * by `distance` from the middle, furthest first, then as they came (the
 * order a stable sort by those two keeps: what `Array.prototype.sort`
 * gave). A radix sort, 16 bits a pass, least significant first: a sort by
 * comparing took seconds for millions of tiles.
 */
function paintOrder(rise: Float64Array, distance: Float64Array): Uint32Array {
  const n = rise.length;
  let order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  let spare = new Uint32Array(n);
  const counts = new Uint32Array(65537);
  const keys = [sortableWords(distance, true), sortableWords(rise, false)];
  for (const words of keys) {
    for (let digit = 0; digit < 4; digit++) {
      const word = digit >> 1;
      const shift = (digit & 1) * 16;
      counts.fill(0);
      for (let i = 0; i < n; i++) {
        counts[((words[i * 2 + word] >>> shift) & 0xffff) + 1]++;
      }
      // A digit all tiles share moves nothing.
      if (counts.includes(n)) continue;
      for (let d = 1; d < counts.length; d++) counts[d] += counts[d - 1];
      for (let k = 0; k < n; k++) {
        const i = order[k];
        spare[counts[(words[i * 2 + word] >>> shift) & 0xffff]++] = i;
      }
      [order, spare] = [spare, order];
    }
  }
  return order;
}

/** The tiles of an Extrude: how high each one rises, and its color. */
export type ExtrudeTiles = {
  /** A tile's side, in pixels. */
  size: number;
  columns: number;
  rows: number;
  /**
   * How high each tile rises, in pixels, by its index (the grid of tiles
   * row by row, `columns` across); NaN for a tile left flat (cut by the
   * edge, with `maskIncomplete`).
   */
  rise: Float64Array;
  /** Each tile's mean color (levels), by its index; undefined where flat. */
  colors: (Rgb | undefined)[];
};

/**
 * Extrude's tiles on a `width` × `height` picture whose tiles' mean colors
 * are `colorOf` (levels, each a sum taken row by row and divided, in
 * doubles): how high each one rises, randomly or by its light.
 */
export function extrudeTiles(
  width: number,
  height: number,
  s: ExtrudeSettings,
  colorOf: (x: number, y: number, w: number, h: number) => Rgb,
): ExtrudeTiles {
  const size = Math.max(2, Math.round(s.size));
  const columns = Math.ceil(width / size);
  const rows = Math.ceil(height / size);
  const rise = new Float64Array(columns * rows).fill(Number.NaN);
  const colors: (Rgb | undefined)[] = new Array(columns * rows);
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
      const at = (y / size) * columns + x / size;
      colors[at] = color;
      rise[at] = s.depth * share;
    }
  }
  return { size, columns, rows, rise, colors };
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
  const { size, columns, rows, rise, colors } = extrudeTiles(
    width,
    height,
    s,
    colorOf,
  );
  const map = new Uint32Array(width * height);
  const cx = width / 2;
  const cy = height / 2;
  // The viewer's distance above the picture: tiles rise toward it.
  const eye = Math.max(width, height) * 1.5;
  // The tiles that rise, as they come (row by row).
  const index = new Int32Array(rise.length);
  const tileRise = new Float64Array(rise.length);
  const distance = new Float64Array(rise.length);
  let n = 0;
  for (let at = 0; at < rise.length; at++) {
    if (Number.isNaN(rise[at])) continue;
    const x = (at % columns) * size;
    const y = Math.floor(at / columns) * size;
    const w = Math.min(size, width - x);
    const h = Math.min(size, height - y);
    index[n] = at;
    tileRise[n] = rise[at];
    distance[n] = Math.hypot(x + w / 2 - cx, y + h / 2 - cy);
    n++;
  }
  // Lower tiles first, then further from the middle: higher, nearer ones cover them.
  const order = paintOrder(tileRise.subarray(0, n), distance.subarray(0, n));
  const corners: Corners = {
    xs: new Float64Array(4),
    ys: new Float64Array(4),
    count: 4,
  };
  const quad = (count: number) => {
    corners.count = count;
    return corners;
  };
  const front = { xs: new Float64Array(4), ys: new Float64Array(4) };
  // Each column's u across a face (a face is never wider than the picture).
  const us = new Int32Array(width);
  for (let k = 0; k < n; k++) {
    const t = order[k];
    const at = index[t];
    const x = (at % columns) * size;
    const y = Math.floor(at / columns) * size;
    const w = Math.min(size, width - x);
    const h = Math.min(size, height - y);
    const code = (light: number) => (EXTRUDE_COLOR | (light << 28) | at) >>> 0;
    // Where a point at this tile's height shows: scaled about the middle.
    const lift = eye / Math.max(1, eye - tileRise[t]);
    const bx0 = x;
    const by0 = y;
    const bx1 = x + w;
    const by1 = y + h;
    const baseX = [bx0, bx1, bx1, bx0];
    const baseY = [by0, by0, by1, by1];
    if (s.type === 'pyramids') {
      const apexX = cx + (x + w / 2 - cx) * lift;
      const apexY = cy + (y + h / 2 - cy) * lift;
      for (let side = 0; side < 4; side++) {
        const next = (side + 1) % 4;
        const c = quad(3);
        c.xs[0] = baseX[side];
        c.ys[0] = baseY[side];
        c.xs[1] = baseX[next];
        c.ys[1] = baseY[next];
        c.xs[2] = apexX;
        c.ys[2] = apexY;
        fillPolygon(map, width, height, c, code(PYRAMID_LIGHTS[side]));
      }
      continue;
    }
    for (let corner = 0; corner < 4; corner++) {
      front.xs[corner] = cx + (baseX[corner] - cx) * lift;
      front.ys[corner] = cy + (baseY[corner] - cy) * lift;
    }
    // The sides between base and front: each a quad, shaded by the way it faces.
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      const c = quad(4);
      c.xs[0] = baseX[side];
      c.ys[0] = baseY[side];
      c.xs[1] = baseX[next];
      c.ys[1] = baseY[next];
      c.xs[2] = front.xs[next];
      c.ys[2] = front.ys[next];
      c.xs[3] = front.xs[side];
      c.ys[3] = front.ys[side];
      fillPolygon(map, width, height, c, code(SIDE_LIGHTS[side]));
    }
    if (s.solid) {
      const c = quad(4);
      c.xs.set(front.xs);
      c.ys.set(front.ys);
      fillPolygon(map, width, height, c, code(0));
      continue;
    }
    // The tile, stretched to its raised face: an upright rectangle (the
    // raise scales about the middle), so the pixels it covers are the
    // scanline's, each column's u and each row's v worked out once.
    const ax = front.xs[0];
    const ay = front.ys[0];
    const cx2 = front.xs[2];
    const cy2 = front.ys[2];
    const left = Math.max(0, Math.ceil(ax - 0.5));
    const right = Math.min(width - 1, Math.floor(cx2 - 0.5));
    const top = Math.max(0, Math.floor(ay));
    const bottom = Math.min(height - 1, Math.ceil(cy2));
    if (right < left) continue;
    for (let px = left; px <= right; px++) {
      us[px - left] = Math.min(
        w - 1,
        Math.max(0, Math.floor(((px + 0.5 - ax) / (cx2 - ax)) * w)),
      );
    }
    for (let py = top; py <= bottom; py++) {
      const mid = py + 0.5;
      if (!(mid >= ay && mid < cy2)) continue;
      const v = Math.min(
        h - 1,
        Math.max(0, Math.floor(((py + 0.5 - ay) / (cy2 - ay)) * h)),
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
