import { gaussianPyramid, type Layer, levelsFor } from './pyramid';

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

/** Edges of a gray picture, each over the picture's mean edge, so light doesn't matter. */
export function edgesOf(
  gray: Float32Array,
  width: number,
  height: number,
): Float32Array {
  const out = new Float32Array(width * height);
  let sum = 0;
  for (let y = 0; y < height; y++) {
    const up = Math.max(0, y - 1) * width;
    const down = Math.min(height - 1, y + 1) * width;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - 1);
      const right = Math.min(width - 1, x + 1);
      const dx = gray[row + right] - gray[row + left];
      const dy = gray[down + x] - gray[up + x];
      const v = Math.sqrt(dx * dx + dy * dy);
      out[row + x] = v;
      sum += v;
    }
  }
  const mean = sum / out.length || 1;
  for (let i = 0; i < out.length; i++) out[i] /= mean;
  return out;
}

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
 * points it samples, their values and steepest descent images, and the
 * Hessian.
 */
type Template = {
  params: number;
  xs: Int32Array;
  ys: Int32Array;
  values: Float64Array;
  /** Each point's steepest descent images, `params` a point. */
  descents: Float64Array;
  hessian: number[][];
};

function templateOf(template: Layer, translationOnly: boolean): Template {
  const { width, height, data } = template;
  const params = translationOnly ? 2 : 6;
  // Steepest descent images and the Hessian, once.
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));
  const xs: number[] = [];
  const ys: number[] = [];
  const values: number[] = [];
  const descents: number[] = [];
  const hessian = Array.from({ length: params }, () =>
    new Array(params).fill(0),
  );
  const sd = new Array<number>(params);
  for (let y = 1; y < height - 1; y += step) {
    for (let x = 1; x < width - 1; x += step) {
      const tx = (data[y * width + x + 1] - data[y * width + x - 1]) / 2;
      const ty = (data[(y + 1) * width + x] - data[(y - 1) * width + x]) / 2;
      if (tx === 0 && ty === 0) continue;
      if (translationOnly) {
        sd[0] = tx;
        sd[1] = ty;
      } else {
        sd[0] = tx * x;
        sd[1] = ty * x;
        sd[2] = tx * y;
        sd[3] = ty * y;
        sd[4] = tx;
        sd[5] = ty;
      }
      for (let i = 0; i < params; i++) {
        for (let j = 0; j < params; j++) hessian[i][j] += sd[i] * sd[j];
      }
      xs.push(x);
      ys.push(y);
      values.push(data[y * width + x]);
      for (let i = 0; i < params; i++) descents.push(sd[i]);
    }
  }
  return {
    params,
    xs: Int32Array.from(xs),
    ys: Int32Array.from(ys),
    values: Float64Array.from(values),
    descents: Float64Array.from(descents),
    hessian,
  };
}

/** Steps in a row that find no warp better than the best so far before giving up. */
const PATIENCE = 8;

/** One level's inverse compositional Lucas–Kanade, from `start`. */
function refine(template: Template, moving: Layer, start: Warp): Warp {
  const { params, xs, ys, values, descents, hessian } = template;
  const { width, height, data } = moving;
  const translationOnly = params === 2;
  const count = xs.length;
  const right = width - 1;
  const bottom = height - 1;
  let warp = start;
  // The warp with the least mean squared error so far: steps that find
  // none less for a while are not converging (another scene, too far
  // off), so that one is kept.
  let least = Number.POSITIVE_INFINITY;
  let best = start;
  let worse = 0;
  for (let iteration = 0; iteration < 30; iteration++) {
    // The six sums of steepest descent times error, each added in the
    // points' order (a translation's two the first two).
    let g0 = 0;
    let g1 = 0;
    let g2 = 0;
    let g3 = 0;
    let g4 = 0;
    let g5 = 0;
    let squared = 0;
    let seen = 0;
    const [w0, w1, w2, w3, w4, w5] = warp;
    for (let k = 0; k < count; k++) {
      const x = xs[k];
      const y = ys[k];
      // Where the warp takes it, sampled between pixels (none past the edge).
      const mx = w0 * x + w2 * y + w4;
      const my = w1 * x + w3 * y + w5;
      if (mx < 0 || my < 0 || mx > right || my > bottom) continue;
      // Whole parts (`| 0` floors what is not below 0).
      const x0 = mx | 0;
      const y0 = my | 0;
      const x1 = x0 < right ? x0 + 1 : right;
      const row0 = y0 * width;
      const row1 = (y0 < bottom ? y0 + 1 : bottom) * width;
      const tx = mx - x0;
      const ty = my - y0;
      const a = data[row0 + x0];
      const c = data[row1 + x0];
      const upper = a + (data[row0 + x1] - a) * tx;
      const lower = c + (data[row1 + x1] - c) * tx;
      const value = upper + (lower - upper) * ty;
      if (Number.isNaN(value)) continue;
      const error = value - values[k];
      squared += error * error;
      seen++;
      const at = k * params;
      g0 += descents[at] * error;
      g1 += descents[at + 1] * error;
      if (translationOnly) continue;
      g2 += descents[at + 2] * error;
      g3 += descents[at + 3] * error;
      g4 += descents[at + 4] * error;
      g5 += descents[at + 5] * error;
    }
    const now = seen ? squared / seen : Number.POSITIVE_INFINITY;
    if (now < least) {
      least = now;
      best = warp;
      worse = 0;
    } else if (++worse === PATIENCE) return best;
    const g = translationOnly ? [g0, g1] : [g0, g1, g2, g3, g4, g5];
    const delta = solve(hessian, g);
    if (!delta) break;
    const d: Warp = translationOnly
      ? [1, 0, 0, 1, delta[0], delta[1]]
      : [1 + delta[0], delta[1], delta[2], 1 + delta[3], delta[4], delta[5]];
    warp = compose(warp, invert(d));
    if (delta.every((v) => Math.abs(v) < 1e-4)) break;
  }
  return warp;
}

const edgeLayer = (gray: Float32Array, width: number, height: number) => ({
  width,
  height,
  channels: 1,
  data: edgesOf(gray, width, height),
});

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
  const refs = gaussianPyramid(edgeLayer(reference, width, height), levels);
  const templates = refs.map((level, i) => templateOf(level, i === levels - 1));
  return (moving) => {
    const moves = gaussianPyramid(edgeLayer(moving, width, height), levels);
    let warp: Warp = IDENTITY;
    for (let level = levels - 1; level >= 0; level--) {
      if (level < levels - 1) {
        // From the level above: the shift doubles.
        warp = [warp[0], warp[1], warp[2], warp[3], warp[4] * 2, warp[5] * 2];
      }
      const coarse = level === levels - 1;
      warp = refine(templates[level], moves[level], warp);
      if (!coarse) warp = refine(templates[level], moves[level], warp);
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
