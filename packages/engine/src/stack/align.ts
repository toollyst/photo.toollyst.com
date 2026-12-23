import { type AlignModule, alignModule } from './align-wasm';
import { halfOf, type Layer, levelsFor } from './pyramid';

/*
 * Aligning photos of one scene taken one after another (Photoshop's
 * Auto-Align, the first step of every merge): an affine warp found coarse
 * to fine by the inverse compositional Lucas–Kanade method. It compares
 * the pictures' edges (gradient sizes, each over its own mean), not their
 * light, so exposures from a bracket line up as well as equal ones. Pure.
 */

/** x' = a·x + c·y + e, y' = b·x + d·y + f: from the reference to the moving picture. */
export type Warp = [number, number, number, number, number, number];

export const IDENTITY: Warp = [1, 0, 0, 1, 0, 0];

/** Where `w` takes the reference's pixel (`x`, `y`) in the moving picture. */
export const apply = (w: Warp, x: number, y: number): [number, number] => [
  w[0] * x + w[2] * y + w[4],
  w[1] * x + w[3] * y + w[5],
];

/** `a` after `b`: x → a(b(x)). */
const compose = (a: Warp, b: Warp): Warp => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

function invert(w: Warp): Warp {
  const det = w[0] * w[3] - w[1] * w[2];
  const a = w[3] / det;
  const b = -w[1] / det;
  const c = -w[2] / det;
  const d = w[0] / det;
  return [a, b, c, d, -(a * w[4] + c * w[5]), -(b * w[4] + d * w[5])];
}

/** Solves the 6 × 6 system `h · x = g` (Gauss–Jordan); null when singular. */
function solve(h: number[][], g: number[]): number[] | null {
  const n = g.length;
  const m = h.map((row, i) => [...row, g[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[pivot][col])) pivot = r;
    }
    if (Math.abs(m[pivot][col]) < 1e-12) return null;
    [m[col], m[pivot]] = [m[pivot], m[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col] / m[col][col];
      for (let k = col; k <= n; k++) m[r][k] -= f * m[col][k];
    }
  }
  return m.map((row, i) => row[n] / row[i]);
}

/**
 * What one level's inverse compositional Lucas–Kanade needs of the
 * reference alone, worked out once for every photo lined up with it: the
 * points it samples with their values and slopes, in the module's memory
 * as `align.wat` reads them, and the Hessian.
 */
type Template = {
  translationOnly: boolean;
  /** Where the points are, and how many. */
  at: number;
  count: number;
  hessian: number[][];
};

/** Bytes of a point (`align.wat`). */
const POINT = 32;

/** Every how many pixels a level is sampled, each way: about 40,000 points at most. */
const stepOf = (width: number, height: number) =>
  Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));

/** A level of a picture's edges, where it is in the module's memory. */
type Level = { width: number; height: number; at: number };

/** The most points a level has. */
const pointsIn = ({ width, height }: Level) => {
  const step = stepOf(width, height);
  const along = (side: number) => Math.ceil(Math.max(0, side - 2) / step);
  return along(width) * along(height);
};

function templateOf(
  { width, height, at: from }: Level,
  translationOnly: boolean,
  { buffer }: WebAssembly.Memory,
  at: number,
): Template {
  const data = new Float32Array(buffer, from, width * height);
  const step = stepOf(width, height);
  const floats = new Float32Array(buffer);
  const doubles = new Float64Array(buffer);
  // The Hessian: the points' slopes and places, multiplied in pairs and
  // added in their order (symmetric; the last two are a shift's).
  const sums = new Float64Array(21);
  const sd = new Float64Array(6);
  let count = 0;
  for (let y = 1; y < height - 1; y += step) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += step) {
      const tx = (data[row + x + 1] - data[row + x - 1]) / 2;
      const ty = (data[row + width + x] - data[row - width + x]) / 2;
      if (tx === 0 && ty === 0) continue;
      sd[0] = tx * x;
      sd[1] = ty * x;
      sd[2] = tx * y;
      sd[3] = ty * y;
      sd[4] = tx;
      sd[5] = ty;
      for (let i = 0, k = 0; i < 6; i++) {
        for (let j = i; j < 6; j++, k++) sums[k] += sd[i] * sd[j];
      }
      const point = at + count++ * POINT;
      floats[point / 4] = x;
      floats[point / 4 + 1] = y;
      floats[point / 4 + 2] = data[row + x];
      doubles[point / 8 + 2] = tx;
      doubles[point / 8 + 3] = ty;
    }
  }
  const whole = Array.from({ length: 6 }, () => new Array<number>(6).fill(0));
  for (let i = 0, k = 0; i < 6; i++) {
    for (let j = i; j < 6; j++, k++) whole[i][j] = whole[j][i] = sums[k];
  }
  const hessian = translationOnly
    ? whole.slice(4).map((row) => row.slice(4))
    : whole;
  return { translationOnly, at, count, hessian };
}

/** Steps in a row that find no warp better than the best so far before giving up. */
const PATIENCE = 8;

/** One level's inverse compositional Lucas–Kanade, from `start`, and whether it gave up. */
function refine(
  template: Template,
  { sums, memory }: AlignModule,
  { width, height, at: data }: Level,
  start: Warp,
): { warp: Warp; gaveUp: boolean } {
  const { translationOnly, at, count, hessian } = template;
  const out = new Float64Array(memory.buffer, 0, 8);
  let warp = start;
  // The warp with the least mean squared error so far: steps that find
  // none less for a while are not converging (another scene, too far
  // off), so that one is kept.
  let least = Number.POSITIVE_INFINITY;
  let best = start;
  let worse = 0;
  for (let iteration = 0; iteration < 30; iteration++) {
    sums(at, count, data, width, width - 1, height - 1, ...warp, 0);
    const [squared, seen] = [out[6], out[7]];
    const now = seen ? squared / seen : Number.POSITIVE_INFINITY;
    if (now < least) {
      least = now;
      best = warp;
      worse = 0;
    } else if (++worse === PATIENCE) return { warp: best, gaveUp: true };
    const g = Array.from(
      translationOnly ? out.subarray(4, 6) : out.subarray(0, 6),
    );
    const delta = solve(hessian, g);
    if (!delta) break;
    const d: Warp = translationOnly
      ? [1, 0, 0, 1, delta[0], delta[1]]
      : [1 + delta[0], delta[1], delta[2], 1 + delta[3], delta[4], delta[5]];
    warp = compose(warp, invert(d));
    if (delta.every((v) => Math.abs(v) < 1e-4)) break;
  }
  return { warp, gaveUp: false };
}

/** A warp's places in 1/1024ths of a pixel, and its slopes as finely over 1024 pixels. */
const PLACE = 2 ** 10;
const SLOPE = 2 ** 20;

/**
 * `warp` on a grid far finer than an alignment tells apart, so copies a
 * float's rounding apart (the GPU's and the CPU's) give the very same
 * one: which pixels a photo covers turns on it.
 */
const settled = (warp: Warp): Warp => {
  const [a, b, c, d, e, f] = warp;
  const on = (v: number, grid: number) => Math.round(v * grid) / grid + 0;
  return [
    on(a, SLOPE),
    on(b, SLOPE),
    on(c, SLOPE),
    on(d, SLOPE),
    on(e, PLACE),
    on(f, PLACE),
  ];
};

/**
 * Lines photos up with `reference` (gray, `width` × `height`): what the
 * reference gives every alignment (its edges' pyramid, each level's
 * points and Hessian) worked out once, and a function giving the warp
 * that takes the reference's pixels to where the same things are in a
 * moving picture of its size: coarse to fine, a shift first, then the
 * full affine.
 */
export function aligner(
  reference: Float32Array,
  width: number,
  height: number,
): (moving: Float32Array) => Warp {
  const levels = levelsFor(width, height, 24);
  // The module's memory: the sums, the gray picture given, the half it is
  // working on, a picture's edges at each level (the reference's, then
  // each moving one's), and the reference's points at each level.
  let end = 64;
  const place = (bytes: number) => {
    const at = end;
    // Two values past each: a pair is written at an odd end.
    end += Math.ceil((bytes + 8) / 16) * 16;
    return at;
  };
  const grayAt = place(width * height * 4);
  const rowsAt = place(halfOf(width) * height * 4);
  const pyramid: Level[] = [];
  for (let level = 0, w = width, h = height; level < levels; level++) {
    pyramid.push({ width: w, height: h, at: place(w * h * 4) });
    w = halfOf(w);
    h = halfOf(h);
  }
  const places = pyramid.map((level) => place(pointsIn(level) * POINT));
  const module = alignModule(end);
  const given = new Float32Array(module.memory.buffer, grayAt, width * height);
  /** `gray`'s edges at every level. */
  const edges = (gray: Float32Array) => {
    given.set(gray);
    module.edges(grayAt, width, height, pyramid[0].at);
    for (let level = 1; level < levels; level++) {
      const above = pyramid[level - 1];
      const { at } = pyramid[level];
      module.reduce(above.at, above.width, above.height, rowsAt, at);
    }
  };
  edges(reference);
  const templates = pyramid.map((level, i) =>
    templateOf(level, i === levels - 1, module.memory, places[i]),
  );
  return (moving) => {
    edges(moving);
    let warp: Warp = IDENTITY;
    for (let level = levels - 1; level >= 0; level--) {
      if (level < levels - 1) {
        // From the level above: the shift doubles.
        warp = [warp[0], warp[1], warp[2], warp[3], warp[4] * 2, warp[5] * 2];
      }
      const found = refine(templates[level], module, pyramid[level], warp);
      warp = found.warp;
      // Again from there, but where it gave up: it would try the same
      // steps from the same warp, and give up the same.
      if (level < levels - 1 && !found.gaveUp) {
        warp = refine(templates[level], module, pyramid[level], warp).warp;
      }
    }
    return settled(warp);
  };
}

/** The warp that lines `moving` up with `reference` (`aligner`'s, for one photo). */
export function alignAffine(
  reference: Float32Array,
  moving: Float32Array,
  width: number,
  height: number,
): Warp {
  return aligner(reference, width, height)(moving);
}

/**
 * Lines up two small made-up pictures and throws the warp away: a thread
 * that will line photos up has its code compiled before the first photo
 * comes (the first alignment on a new thread takes about three times as
 * long). Nothing is kept.
 */
export function warmUpAligner() {
  const width = 256;
  const height = 192;
  const picture = (dx: number, dy: number) => {
    const gray = new Float32Array(width * height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        gray[y * width + x] =
          0.5 + 0.25 * Math.sin((x + dx) / 13) * Math.cos((y + dy) / 17);
      }
    }
    return gray;
  };
  aligner(picture(0, 0), width, height)(picture(1.5, -1));
}

/**
 * Rows `from` to `to` of `image` (a `width` × `height` picture with
 * `channels` values a pixel) warped by `warp`, into `out` and `covered`
 * (those rows), from `data`'s rows `top` to `bottom` (the rows round
 * them). Null when done; when a pixel needs a row outside them, nothing
 * is written and the rows they need come back.
 */
export function warpRows(
  data: Float32Array,
  top: number,
  bottom: number,
  width: number,
  height: number,
  channels: number,
  warp: Warp,
  from: number,
  to: number,
  out: Float32Array,
  covered: Uint8Array,
): [number, number] | null {
  if (top > 0 || bottom < height - 1) {
    let least = top;
    let most = bottom;
    for (let y = from; y < to; y++) {
      for (let x = 0; x < width; x++) {
        const [mx, my] = apply(warp, x, y);
        if (mx < 0 || my < 0 || mx > width - 1 || my > height - 1) continue;
        const y0 = Math.floor(my);
        least = Math.min(least, y0);
        most = Math.max(most, Math.min(height - 1, y0 + 1));
      }
    }
    if (least < top || most > bottom) return [least, most];
  }
  for (let y = from; y < to; y++) {
    for (let x = 0; x < width; x++) {
      const [mx, my] = apply(warp, x, y);
      if (mx < 0 || my < 0 || mx > width - 1 || my > height - 1) continue;
      const at = (y - from) * width + x;
      covered[at] = 1;
      const x0 = Math.floor(mx);
      const y0 = Math.floor(my);
      const x1 = Math.min(width - 1, x0 + 1);
      const y1 = Math.min(height - 1, y0 + 1);
      const tx = mx - x0;
      const ty = my - y0;
      const row0 = (y0 - top) * width;
      const row1 = (y1 - top) * width;
      for (let c = 0; c < channels; c++) {
        const a = data[(row0 + x0) * channels + c];
        const b = data[(row0 + x1) * channels + c];
        const d = data[(row1 + x0) * channels + c];
        const e = data[(row1 + x1) * channels + c];
        const upper = a + (b - a) * tx;
        out[at * channels + c] = upper + (d + (e - d) * tx - upper) * ty;
      }
    }
  }
  return null;
}

/** `image` (any channels) warped so it lines up with the reference: each pixel read where `warp` says. */
export function warpLayer(
  image: Layer,
  warp: Warp,
): { image: Layer; covered: Uint8Array } {
  const { width, height, channels, data } = image;
  const out = new Float32Array(data.length);
  const covered = new Uint8Array(width * height);
  warpRows(
    data,
    0,
    height - 1,
    width,
    height,
    channels,
    warp,
    0,
    height,
    out,
    covered,
  );
  return { image: { ...image, data: out }, covered };
}
