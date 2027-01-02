import { boxBlur } from '../core/pixels/box-blur';
import { gaussianPyramid, halfOf, type Layer, levelsFor } from './pyramid';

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
    for (let x = 0; x < width; x++) {
      const at = (dx: number, dy: number) =>
        gray[
          Math.min(height - 1, Math.max(0, y + dy)) * width +
            Math.min(width - 1, Math.max(0, x + dx))
        ];
      const v = Math.hypot(at(1, 0) - at(-1, 0), at(0, 1) - at(0, -1));
      out[y * width + x] = v;
      sum += v;
    }
  }
  const mean = sum / out.length || 1;
  for (let i = 0; i < out.length; i++) out[i] /= mean;
  return out;
}

const sample = (image: Layer, x: number, y: number): number => {
  const { width, height, data } = image;
  if (x < 0 || y < 0 || x > width - 1 || y > height - 1) return Number.NaN;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const top =
    data[y0 * width + x0] +
    (data[y0 * width + x1] - data[y0 * width + x0]) * tx;
  const bottom =
    data[y1 * width + x0] +
    (data[y1 * width + x1] - data[y1 * width + x0]) * tx;
  return top + (bottom - top) * ty;
};

/** Where `w` takes the reference's pixel (`x`, `y`) in the moving picture. */
export const apply = (w: Warp, x: number, y: number): [number, number] => [
  w[0] * x + w[2] * y + w[4],
  w[1] * x + w[3] * y + w[5],
];

/** `a` after `b`: x → a(b(x)). */
export const compose = (a: Warp, b: Warp): Warp => [
  a[0] * b[0] + a[2] * b[1],
  a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4],
  a[1] * b[4] + a[3] * b[5] + a[5],
];

/** The way back: from the moving picture's pixels to the reference's. */
export function invertWarp(w: Warp): Warp {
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

/** One level's inverse compositional Lucas–Kanade, from `start`; by the pixels `use` has alone, when given. */
function refine(
  template: Layer,
  moving: Layer,
  start: Warp,
  translationOnly: boolean,
  use?: Uint8Array,
): Warp {
  const { width, height, data } = template;
  const params = translationOnly ? 2 : 6;
  // Steepest descent images and the Hessian, once.
  const step = Math.max(1, Math.floor(Math.sqrt((width * height) / 40000)));
  const points: { x: number; y: number; t: number; sd: number[] }[] = [];
  const hessian = Array.from({ length: params }, () =>
    new Array(params).fill(0),
  );
  for (let y = 1; y < height - 1; y += step) {
    // Of a part, a few lines may be all there is: no column is passed over in every row.
    const first = use ? 1 + ((((y - 1) / step) * 3) % step) : 1;
    for (let x = first; x < width - 1; x += step) {
      if (use && !use[y * width + x]) continue;
      const tx = (data[y * width + x + 1] - data[y * width + x - 1]) / 2;
      const ty = (data[(y + 1) * width + x] - data[(y - 1) * width + x]) / 2;
      if (tx === 0 && ty === 0) continue;
      const sd = translationOnly
        ? [tx, ty]
        : [tx * x, ty * x, tx * y, ty * y, tx, ty];
      for (let i = 0; i < params; i++) {
        for (let j = 0; j < params; j++) hessian[i][j] += sd[i] * sd[j];
      }
      points.push({ x, y, t: data[y * width + x], sd });
    }
  }
  let warp = start;
  for (let iteration = 0; iteration < 30; iteration++) {
    const g = new Array(params).fill(0);
    for (const { x, y, t, sd } of points) {
      const [mx, my] = apply(warp, x, y);
      const value = sample(moving, mx, my);
      if (Number.isNaN(value)) continue;
      const error = value - t;
      for (let i = 0; i < params; i++) g[i] += sd[i] * error;
    }
    const delta = solve(hessian, g);
    if (!delta) break;
    const d: Warp = translationOnly
      ? [1, 0, 0, 1, delta[0], delta[1]]
      : [1 + delta[0], delta[1], delta[2], 1 + delta[3], delta[4], delta[5]];
    warp = compose(warp, invertWarp(d));
    if (delta.every((v) => Math.abs(v) < 1e-4)) break;
  }
  return warp;
}

/**
 * The warp that takes the reference's pixels to where the same things are
 * in the moving picture (both gray, `width` × `height`): coarse to fine, a
 * shift first, then the full affine.
 */
export const alignAffine = (
  reference: Float32Array,
  moving: Float32Array,
  width: number,
  height: number,
): Warp =>
  aligned(
    { width, height, channels: 1, data: edgesOf(reference, width, height) },
    { width, height, channels: 1, data: edgesOf(moving, width, height) },
  );

/** `alignAffine` of what the shots are told by: their edges, or their light. */
function aligned(reference: Layer, moving: Layer): Warp {
  const levels = levelsFor(reference.width, reference.height, 24);
  const refs = gaussianPyramid(reference, levels);
  const moves = gaussianPyramid(moving, levels);
  let warp: Warp = IDENTITY;
  for (let level = levels - 1; level >= 0; level--) {
    if (level < levels - 1) {
      // From the level above: the shift doubles.
      warp = [warp[0], warp[1], warp[2], warp[3], warp[4] * 2, warp[5] * 2];
    }
    const coarse = level === levels - 1;
    warp = refine(refs[level], moves[level], warp, coarse);
    if (!coarse) warp = refine(refs[level], moves[level], warp, false);
  }
  return warp;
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

/** What shots of a run are told by, to line them up: `edges` when their exposure differs, `light` when their focus may. */
export type LinedUpBy = 'edges' | 'light';

/** How far light is smoothed before shots are lined up by it: past it, focus changes nothing. */
const SOFT = 5;

/**
 * A shot's broad light over its mean and spread: where a shot is in focus
 * its edges are elsewhere than in the next, but its light is not.
 */
function lightOf(gray: Float32Array, width: number, height: number) {
  const out = gray.slice();
  boxBlur(out, width, height, SOFT, 1);
  let sum = 0;
  let squares = 0;
  for (const v of out) {
    sum += v;
    squares += v * v;
  }
  const mean = sum / out.length;
  const spread = Math.sqrt(Math.max(1e-12, squares / out.length - mean * mean));
  for (let p = 0; p < out.length; p++) out[p] = (out[p] - mean) / spread;
  return out;
}

/** How unlike two shots are with `warp` between them, over what both show (of `use`, when given); more than anything when they share too little. */
function unlike(
  reference: Layer,
  moving: Layer,
  warp: Warp,
  use?: Uint8Array,
): number {
  const { width, height, data } = reference;
  let sum = 0;
  let count = 0;
  let all = 0;
  for (let y = 1; y < height - 1; y += 2) {
    for (let x = 1; x < width - 1; x += 2) {
      if (use && !use[y * width + x]) continue;
      all++;
      const value = sample(moving, ...apply(warp, x, y));
      if (Number.isNaN(value)) continue;
      // Past a strong edge, stronger says no more: one pole must not decide.
      sum += Math.abs(Math.min(4, value) - Math.min(4, data[y * width + x]));
      count++;
    }
  }
  return count > all / 3 ? sum / count : Number.POSITIVE_INFINITY;
}

/** Two shots one after another of one scene differ in size by no more than this: a lens breathes, nobody walks. */
const BREATH = 0.06;

/** Lined up, two shots are this much less unlike, or they lay right already: light that moves alone gains less. */
const CLEARLY = 0.85;

const isLikely = ([a, b, c, d]: Warp) =>
  Math.abs(Math.hypot(a, b) - 1) < BREATH &&
  Math.abs(Math.hypot(c, d) - 1) < BREATH &&
  Math.abs(a * c + b * d) < BREATH;

/**
 * How each of a run of shots (gray, `width` × `height`) lies to shot
 * `reference`: where its pixels are in that shot. Each is lined up with the
 * one beside it in the run, the most like it (its exposure, its focus),
 * and through those with the reference; where that makes two shots no more
 * alike than they were, they are taken as they are.
 */
export function lineUp(
  grays: Float32Array[],
  reference: number,
  width: number,
  height: number,
  by: LinedUpBy = 'edges',
): Warp[] {
  const out: Warp[] = grays.map(() => IDENTITY);
  const told = grays.map(
    (gray): Layer => ({
      width,
      height,
      channels: 1,
      data: (by === 'edges' ? edgesOf : lightOf)(gray, width, height),
    }),
  );
  const step = (k: number, beside: number) => {
    const found = aligned(told[beside], told[k]);
    const isBetter =
      isLikely(found) &&
      unlike(told[beside], told[k], found) <
        unlike(told[beside], told[k], IDENTITY) * CLEARLY;
    out[k] = isBetter ? compose(found, out[beside]) : out[beside];
  };
  for (let k = reference - 1; k >= 0; k--) step(k, k + 1);
  for (let k = reference + 1; k < grays.length; k++) step(k, k - 1);
  return out;
}

/** Every cell of half the size whose pixels, and those beside them, are all in `use`. */
function halfOfUse(use: Uint8Array, width: number, height: number): Uint8Array {
  const w = halfOf(width);
  const h = halfOf(height);
  const out = new Uint8Array(w * h).fill(1);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (use[y * width + x]) continue;
      for (let j = Math.max(0, (y - 1) >> 1); j <= (y + 2) >> 1 && j < h; j++) {
        for (
          let i = Math.max(0, (x - 1) >> 1);
          i <= (x + 2) >> 1 && i < w;
          i++
        ) {
          out[j * w + i] = 0;
        }
      }
    }
  }
  return out;
}

/** Fewer pixels than this to go by, and two shots are taken as they lie. */
const LEAST_USED = 400;
/** How many times over two shots that nearly lie right are halved: what is left to find is a few pixels. */
const NEAR_LEVELS = 4;

/**
 * Two shots that nearly lie right (gray, `width` × `height`) laid right by
 * their edges where `use` has both (1s): what is in a hole, or past an edge
 * of one of them, tells nothing. As they lie when nothing better is found.
 */
export function alignWhere(
  reference: Float32Array,
  moving: Float32Array,
  use: Uint8Array,
  width: number,
  height: number,
): Warp {
  const layers = [reference, moving].map(
    (gray): Layer => ({
      width,
      height,
      channels: 1,
      data: edgesOf(gray, width, height),
    }),
  );
  const levels = Math.min(NEAR_LEVELS, levelsFor(width, height, 24));
  const [refs, moves] = layers.map((layer) => gaussianPyramid(layer, levels));
  const uses = [use];
  for (let level = 1; level < levels; level++) {
    const { width: w, height: h } = refs[level - 1];
    uses.push(halfOfUse(uses[level - 1], w, h));
  }
  const near = ([a, b, c, d]: Warp) =>
    Math.max(Math.abs(a - 1), Math.abs(b), Math.abs(c), Math.abs(d - 1)) <
    BREATH;
  let warp: Warp = IDENTITY;
  for (let level = levels - 1; level >= 0; level--) {
    const scale = 2 ** level;
    const at = (w: Warp, by: number): Warp => [
      w[0],
      w[1],
      w[2],
      w[3],
      w[4] * by,
      w[5] * by,
    ];
    const used = uses[level].reduce((sum, v) => sum + v, 0);
    if (used < LEAST_USED) continue;
    for (const shiftOnly of [true, false]) {
      const from = at(warp, 1 / scale);
      const found = refine(
        refs[level],
        moves[level],
        from,
        shiftOnly,
        uses[level],
      );
      const better =
        found.every(Number.isFinite) &&
        near(found) &&
        unlike(refs[level], moves[level], found, uses[level]) <
          unlike(refs[level], moves[level], from, uses[level]);
      if (better) warp = at(found, scale);
    }
  }
  return warp;
}
