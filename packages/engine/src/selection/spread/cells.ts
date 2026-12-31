import { toLinear } from '../../core/color/color-space';
import type { Pixels } from '../../core/color/palette';
import { finish, type Steps } from '../edging/plane';

/*
 * A picture in small cells that follow its edges, for a brush that selects
 * by rubbing (`spread.ts`): each a patch of about one color, a fourth to an
 * eighth of the brush wide. Made tile by tile, only where a brush comes
 * near, on the picture's own pixels for a small brush and on a smaller copy
 * for a large one. Pure: the same picture and brush make the same cells on
 * any thread.
 */

/** How finely a brush sees the picture. */
export type Grain = {
  /** Pixels of the picture a cell is about wide. */
  cell: number;
  /** Pixels of the picture to one of the copy it is seen on. */
  pixel: number;
  /** Pixels of the copy a tile is wide. */
  side: number;
};

/** Cells along a tile, each way. */
const ALONG = 16;
/** Pixels of the copy a cell is wide, where the picture has them. */
const CELL = 16;
/** The least a cell is wide: fewer pixels tell no color of their own. */
const LEAST = 4;

/** How finely a brush so many pixels wide sees. */
export function grainOf(brush: number): Grain {
  const cell = Math.max(
    LEAST,
    2 ** Math.floor(Math.log2(Math.max(1, brush) / 4)),
  );
  const pixel = Math.max(1, cell / CELL);
  return { cell, pixel, side: (cell / pixel) * ALONG };
}

/** The colors a cell has: L, a, b, and how opaque it is (0–100). */
export const CHANNELS = 4;

/** Where cells meet: which two, how long, and how strong the edge is there (added up along it). */
export type Borders = {
  a: Uint16Array;
  b: Uint16Array;
  length: Float32Array;
  strength: Float32Array;
};

/** One tile's cells. */
export type Tile = {
  /** Its size on the copy, less where the picture ends. */
  width: number;
  height: number;
  /** Cells it has. */
  count: number;
  /** Which cell each pixel of the copy is of. */
  labels: Uint8Array;
  /** Pixels in each. */
  size: Float32Array;
  /** The mean color of each. */
  mean: Float32Array;
  borders: Borders;
  /** How strong edges are along its four sides: where the next tile's cells meet these. */
  rim: {
    left: Float32Array;
    top: Float32Array;
    right: Float32Array;
    bottom: Float32Array;
  };
};

/** The binomial blur's reach, twice, and one more for the slope. */
const MARGIN = 5;
/** Steps an edge's strength is told apart in as cells grow: eight to a ΔE. */
const STEPS = 8;
const BUCKETS = 512;

/** What a tile is worked out on, used again by the next. */
class Room {
  readonly lab: Float32Array;
  readonly blurred: Float32Array;
  readonly row: Float32Array;
  readonly slope: Float32Array;
  readonly next: Int32Array;
  readonly head = new Int32Array(BUCKETS);
  readonly tail = new Int32Array(BUCKETS);
  readonly meets = new Int32Array(1 << 16).fill(-1);

  constructor(side: number) {
    const all = (side + 2 * MARGIN) ** 2;
    this.lab = new Float32Array(all * CHANNELS);
    this.blurred = new Float32Array(all * CHANNELS);
    this.row = new Float32Array((side + 2 * MARGIN) * CHANNELS);
    this.slope = new Float32Array(side * side);
    this.next = new Int32Array(side * side);
  }
}

const rooms = new Map<number, Room>();
/** `ahead`: another for what is made in steps, as one made at once comes between them. */
const roomOf = (side: number, ahead = false) => {
  const key = ahead ? -side : side;
  const room = rooms.get(key) ?? new Room(side);
  rooms.set(key, room);
  return room;
};

/** sRGB (0–255) in linear light, in eighths of a level. */
const LIGHT = Float32Array.from({ length: 255 * 8 + 1 }, (_, i) =>
  toLinear(i / 8 / 255),
);
/** The same by whole levels. */
const LEVELS = Float32Array.from({ length: 256 }, (_, i) => LIGHT[8 * i]);
/** CIELAB's curve over 0–1, finer than a tenth of a ΔE. */
const CURVE_STEPS = 1 << 14;
const CURVE = Float32Array.from({ length: CURVE_STEPS + 1 }, (_, i) => {
  const t = i / CURVE_STEPS;
  return t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116;
});
const curve = (t: number) =>
  CURVE[(Math.min(1, Math.max(0, t)) * CURVE_STEPS + 0.5) | 0];

/** The size of the copy a grain sees a picture on. */
export const seenSize = (
  { width, height }: { width: number; height: number },
  { pixel }: Grain,
) => ({
  width: Math.ceil(width / pixel),
  height: Math.ceil(height / pixel),
});

/**
 * The colors of the copy from `left`, `top` on, `wide` × `high` of them
 * into `out`: past the picture's end its last ones again. Clear pixels have
 * the color of nothing, a middle gray, and how opaque they are tells them
 * apart. Whether all of it is opaque.
 */
function colorsOf(
  { data, width, height }: Pixels,
  pixel: number,
  left: number,
  top: number,
  wide: number,
  high: number,
  out: Float32Array,
): boolean {
  const lastX = Math.ceil(width / pixel) - 1;
  const lastY = Math.ceil(height / pixel) - 1;
  let to = 0;
  let solid = true;
  for (let v = 0; v < high; v++) {
    const y = Math.min(lastY, Math.max(0, top + v));
    const y0 = y * pixel;
    const y1 = Math.min(height, y0 + pixel);
    for (let u = 0; u < wide; u++, to += CHANNELS) {
      const x = Math.min(lastX, Math.max(0, left + u));
      const x0 = x * pixel;
      const x1 = Math.min(width, x0 + pixel);
      // CIELAB of its own white (D65): how far colors are apart is all that counts.
      let r = 0;
      let g = 0;
      let b = 0;
      let cover = 1;
      const one = (y0 * width + x0) * 4;
      if (pixel === 1 && data[one + 3] === 255) {
        r = LEVELS[data[one]];
        g = LEVELS[data[one + 1]];
        b = LEVELS[data[one + 2]];
      } else {
        let red = 0;
        let green = 0;
        let blue = 0;
        let alpha = 0;
        for (let py = y0; py < y1; py++) {
          for (
            let at = (py * width + x0) * 4, px = x0;
            px < x1;
            px++, at += 4
          ) {
            const a = data[at + 3];
            red += data[at] * a;
            green += data[at + 1] * a;
            blue += data[at + 2] * a;
            alpha += a;
          }
        }
        cover = alpha / ((x1 - x0) * (y1 - y0) * 255);
        solid &&= cover === 1;
        if (!alpha) {
          out[to] = 50;
          out[to + 1] = 0;
          out[to + 2] = 0;
          out[to + 3] = 0;
          continue;
        }
        r = LIGHT[((8 * red) / alpha + 0.5) | 0];
        g = LIGHT[((8 * green) / alpha + 0.5) | 0];
        b = LIGHT[((8 * blue) / alpha + 0.5) | 0];
      }
      const fx = curve(0.43394 * r + 0.37621 * g + 0.18985 * b);
      const fy = curve(0.21264 * r + 0.71517 * g + 0.07219 * b);
      const fz = curve(0.01775 * r + 0.10948 * g + 0.87277 * b);
      out[to] = 50 + (116 * fy - 66) * cover;
      out[to + 1] = 500 * (fx - fy) * cover;
      out[to + 2] = 200 * (fy - fz) * cover;
      out[to + 3] = 100 * cover;
    }
  }
  return solid;
}

/** 1 4 6 4 1 along rows and down columns, `cut` pixels in from each side: what is nearer isn't there to be read. */
function blur(
  from: Float32Array,
  to: Float32Array,
  row: Float32Array,
  wide: number,
  high: number,
  cut: number,
  solid: boolean,
) {
  const line = wide * CHANNELS;
  const [near, far] = [CHANNELS, 2 * CHANNELS];
  // How opaque it is is the same all over then.
  const channels = solid ? CHANNELS - 1 : CHANNELS;
  for (let y = cut; y < high - cut; y++) {
    const at = y * line;
    for (let c = 0; c < channels; c++) {
      // Down first, a row at a time, then along it.
      for (let i = c; i < line; i += CHANNELS) {
        const p = at + i;
        row[i] =
          (from[p - 2 * line] +
            from[p + 2 * line] +
            4 * (from[p - line] + from[p + line]) +
            6 * from[p]) /
          16;
      }
      const end = line - cut * CHANNELS;
      for (let i = cut * CHANNELS + c; i < end; i += CHANNELS) {
        to[at + i] =
          (row[i - far] +
            row[i + far] +
            4 * (row[i - near] + row[i + near]) +
            6 * row[i]) /
          16;
      }
    }
    if (!solid) continue;
    for (let i = CHANNELS - 1; i < line; i += CHANNELS) to[at + i] = 100;
  }
}

/** One tile's cells, `tx`, `ty` along the copy. */
export const makeTile = (
  picture: Pixels,
  grain: Grain,
  tx: number,
  ty: number,
): Tile => finish(tileSteps(picture, grain, tx, ty, roomOf(grain.side)));

/** The same in steps of a few ms, ahead of what asks for it: one at a time, though others are made at once meanwhile. */
export function* tileAhead(
  picture: Pixels,
  grain: Grain,
  tx: number,
  ty: number,
): Steps<Tile> {
  return yield* tileSteps(picture, grain, tx, ty, roomOf(grain.side, true));
}

function* tileSteps(
  picture: Pixels,
  { pixel, side }: Grain,
  tx: number,
  ty: number,
  room: Room,
): Steps<Tile> {
  const seen = seenSize(picture, { cell: 0, pixel, side });
  const [left, top] = [tx * side, ty * side];
  const width = Math.min(side, seen.width - left);
  const height = Math.min(side, seen.height - top);
  const { lab, blurred, row, slope } = room;
  const wide = width + 2 * MARGIN;
  const high = height + 2 * MARGIN;
  const bands = 3;
  let solid = true;
  for (let band = 0; band < bands; band++) {
    const [from, to] = [band, band + 1].map((k) =>
      Math.round((high * k) / bands),
    );
    const into = lab.subarray(from * wide * CHANNELS);
    const all = colorsOf(
      picture,
      pixel,
      left - MARGIN,
      top - MARGIN + from,
      wide,
      to - from,
      into,
    );
    solid &&= all;
    yield;
  }
  blur(lab, blurred, row, wide, high, 2, solid);
  // Edges are looked for in it blurred once more, colors are of the first.
  blur(blurred, lab, row, wide, high, 4, solid);
  const line = wide * CHANNELS;
  const channels = solid ? CHANNELS - 1 : CHANNELS;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = ((y + MARGIN) * wide + x + MARGIN) * CHANNELS;
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const across = lab[at + c + CHANNELS] - lab[at + c - CHANNELS];
        const down = lab[at + c + line] - lab[at + c - line];
        sum += across * across + down * down;
      }
      slope[y * width + x] = Math.sqrt(sum) / 2;
    }
  }

  yield;
  const labels = new Uint8Array(width * height);
  const count = grow(room, labels, width, height, side / ALONG);

  yield;
  const size = new Float32Array(count);
  const mean = new Float32Array(count * CHANNELS);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = labels[y * width + x];
      const at = ((y + MARGIN) * wide + x + MARGIN) * CHANNELS;
      size[cell]++;
      for (let c = 0; c < CHANNELS; c++) {
        mean[cell * CHANNELS + c] += blurred[at + c];
      }
    }
  }
  for (let cell = 0; cell < count; cell++) {
    for (let c = 0; c < CHANNELS; c++) mean[cell * CHANNELS + c] /= size[cell];
  }

  const column = (x: number) =>
    Float32Array.from({ length: height }, (_, y) => slope[y * width + x]);
  return {
    width,
    height,
    count,
    labels,
    size,
    mean,
    borders: meeting(room, labels, slope, width, height),
    rim: {
      left: column(0),
      right: column(width - 1),
      top: slope.slice(0, width),
      bottom: slope.slice((height - 1) * width, height * width),
    },
  };
}

/**
 * Cells from a seed each, at the flattest place about the middle of every
 * `step` × `step`, grown over the flat first and up to edges last, so where
 * two meet is along an edge if there is one between them. Their number.
 */
function grow(
  { slope, next, head, tail }: Room,
  labels: Uint8Array,
  width: number,
  height: number,
  step: number,
): number {
  const all = width * height;
  const taken = new Uint8Array(all);
  head.fill(-1);
  const put = (p: number, bucket: number) => {
    next[p] = -1;
    if (head[bucket] < 0) head[bucket] = p;
    else next[tail[bucket]] = p;
    tail[bucket] = p;
  };
  const about = Math.max(1, Math.floor(step / 3));
  let count = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const [mx, my] = [
        Math.floor((x + Math.min(width, x + step)) / 2),
        Math.floor((y + Math.min(height, y + step)) / 2),
      ];
      let [best, least] = [my * width + mx, Number.POSITIVE_INFINITY];
      for (
        let v = Math.max(y, my - about);
        v <= Math.min(height - 1, y + step - 1, my + about);
        v++
      ) {
        for (
          let u = Math.max(x, mx - about);
          u <= Math.min(width - 1, x + step - 1, mx + about);
          u++
        ) {
          // Of places as flat, the one nearest the middle.
          const far = Math.max(Math.abs(u - mx), Math.abs(v - my));
          const value = slope[v * width + u] + far * 1e-3;
          if (value < least) {
            least = value;
            best = v * width + u;
          }
        }
      }
      labels[best] = count++;
      taken[best] = 1;
      put(best, 0);
    }
  }
  for (let bucket = 0; bucket < BUCKETS; bucket++) {
    // What grows on goes in this one or a later one: never back.
    for (;;) {
      const p = head[bucket];
      if (p < 0) break;
      head[bucket] = next[p];
      const x = p % width;
      const label = labels[p];
      for (let way = 0; way < 4; way++) {
        let q = -1;
        if (way === 0) q = x > 0 ? p - 1 : -1;
        else if (way === 1) q = x < width - 1 ? p + 1 : -1;
        else if (way === 2) q = p - width;
        else q = p + width < all ? p + width : -1;
        if (q < 0 || taken[q]) continue;
        taken[q] = 1;
        labels[q] = label;
        put(q, Math.max(bucket, Math.min(BUCKETS - 1, slope[q] * STEPS) | 0));
      }
    }
  }
  return count;
}

/** Where the cells of a tile meet one another. */
function meeting(
  { meets }: Room,
  labels: Uint8Array,
  slope: Float32Array,
  width: number,
  height: number,
): Borders {
  const [a, b, length, strength]: number[][] = [[], [], [], []];
  const met = (p: number, q: number) => {
    if (labels[p] === labels[q]) return;
    const low = Math.min(labels[p], labels[q]);
    const high = Math.max(labels[p], labels[q]);
    const key = (low << 8) | high;
    let at = meets[key];
    if (at < 0) {
      at = a.length;
      meets[key] = at;
      a.push(low);
      b.push(high);
      length.push(0);
      strength.push(0);
    }
    length[at]++;
    strength[at] += Math.max(slope[p], slope[q]);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      if (x + 1 < width) met(p, p + 1);
      if (y + 1 < height) met(p, p + width);
    }
  }
  a.forEach((low, i) => {
    meets[(low << 8) | b[i]] = -1;
  });
  return {
    a: Uint16Array.from(a),
    b: Uint16Array.from(b),
    length: Float32Array.from(length),
    strength: Float32Array.from(strength),
  };
}

/** Where the cells of two tiles beside each other meet: `to` is right of `from`, or below it. */
export function meetingAcross(from: Tile, to: Tile, below: boolean): Borders {
  const along = below ? Math.min(from.width, to.width) : from.height;
  const found = new Map<number, number>();
  const [a, b, length, strength]: number[][] = [[], [], [], []];
  for (let i = 0; i < along; i++) {
    const p = below
      ? (from.height - 1) * from.width + i
      : i * from.width + from.width - 1;
    const q = below ? i : i * to.width;
    const key = (from.labels[p] << 8) | to.labels[q];
    let at = found.get(key);
    if (at === undefined) {
      at = a.length;
      found.set(key, at);
      a.push(from.labels[p]);
      b.push(to.labels[q]);
      length.push(0);
      strength.push(0);
    }
    length[at]++;
    strength[at] += below
      ? Math.max(from.rim.bottom[i], to.rim.top[i])
      : Math.max(from.rim.right[i], to.rim.left[i]);
  }
  return {
    a: Uint16Array.from(a),
    b: Uint16Array.from(b),
    length: Float32Array.from(length),
    strength: Float32Array.from(strength),
  };
}
