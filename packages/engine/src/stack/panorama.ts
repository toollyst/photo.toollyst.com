import { boxBlur } from '../core/box-blur';
import type { LevelPixels } from '../retouch/pixels';
import { type Feature, features, type Gray, matchIndices } from './features';
import {
  applyH,
  type Homography,
  IDENTITY_H,
  invertH,
  type Model,
  multiplyH,
  ransac,
  solve,
} from './homography';

/*
 * Photoshop's Photomerge: photos that overlap stitched into one picture.
 * Each pair's shared points (`features.ts`) give how one lands on the other
 * (`homography.ts`); the best-matched pairs join every photo to the first,
 * the reference. Perspective keeps straight lines straight (a flat scene, a
 * few shots); cylindrical first wraps each photo round a cylinder at the
 * lens's focal length (found from the pairs), so a wide sweep doesn't
 * stretch at its ends; reposition only moves, turns and scales. The photos
 * meet along seams where each is furthest from its own edge, blended
 * across them and evened out in exposure (Brown and Lowe's gain
 * compensation); the clear around may be cropped off. Pure: pixels in,
 * pixels out.
 */

export type PanoramaLayout =
  | 'auto'
  | 'perspective'
  | 'cylindrical'
  | 'reposition';

export type Placed = {
  /** Which photo. */
  index: number;
  /** From the photo (or its cylinder) to the panorama. */
  h: Homography;
};

export type PanoramaPlan = {
  layout: Exclude<PanoramaLayout, 'auto'>;
  /** Pixels; set when the photos are wrapped round a cylinder. */
  focal: number | null;
  placed: Placed[];
  /** Photos that matched none of the others. */
  dropped: number[];
  /** Each photo's size, as planned. */
  sizes: { width: number; height: number }[];
};

export type Pixels = {
  data: Uint8ClampedArray;
  width: number;
  height: number;
};

/** Bytes, or the GPU engine's unrounded levels (0–255 as floats): what stitching takes. */
export type StitchPixels = Pixels | LevelPixels;

/** An array of `pixels`' kind, `length` long. */
export const likeData = <T extends StitchPixels>(pixels: T, length: number) =>
  new (pixels.data.constructor as new (length: number) => T['data'])(length);

/** A photo's brightness (Rec. 601, 0–1), what its points are matched on. */
export const grayOf = ({ data, width, height }: StitchPixels): Gray => {
  const out = new Float32Array(width * height);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      (0.299 * data[p * 4] +
        0.587 * data[p * 4 + 1] +
        0.114 * data[p * 4 + 2]) /
      255;
  }
  return { data: out, width, height };
};

/** The fewest shared points that join two photos. */
const LEAST = 12;

/** A point of a photo on the cylinder round its center, `focal` away. */
export function toCylinder(
  x: number,
  y: number,
  size: { width: number; height: number },
  focal: number,
): [number, number] {
  const dx = x - size.width / 2;
  const dy = y - size.height / 2;
  return [focal * Math.atan2(dx, focal), (focal * dy) / Math.hypot(dx, focal)];
}

/** Back from the cylinder to the photo; null past its sides. */
export function fromCylinder(
  u: number,
  v: number,
  size: { width: number; height: number },
  focal: number,
): [number, number] | null {
  const turn = u / focal;
  if (Math.abs(turn) >= Math.PI / 2 - 1e-3) return null;
  const dx = focal * Math.tan(turn);
  return [
    size.width / 2 + dx,
    size.height / 2 + (v * Math.hypot(dx, focal)) / focal,
  ];
}

const sq = (value: number) => (Number.isFinite(value) ? value : Number.NaN);

/**
 * The focal lengths a turning camera's homography (in pixels from each
 * photo's center) says the two shots had (Szeliski), or null.
 */
export function focalOf(h: Homography): number | null {
  const pick = (v1: number, v2: number, d1: number, d2: number) => {
    const [a, b] = v1 < v2 ? [v2, v1] : [v1, v2];
    if (a > 0 && b > 0) return Math.sqrt(Math.abs(d1) > Math.abs(d2) ? v1 : v2);
    return a > 0 ? Math.sqrt(a) : Number.NaN;
  };
  let d1 = h[6] * h[7];
  let d2 = (h[7] - h[6]) * (h[7] + h[6]);
  const f1 = pick(
    sq(-(h[0] * h[1] + h[3] * h[4]) / d1),
    sq((h[0] * h[0] + h[3] * h[3] - h[1] * h[1] - h[4] * h[4]) / d2),
    d1,
    d2,
  );
  d1 = h[0] * h[3] + h[1] * h[4];
  d2 = h[0] * h[0] + h[1] * h[1] - h[3] * h[3] - h[4] * h[4];
  const f0 = pick(
    sq((-h[2] * h[5]) / d1),
    sq((h[5] * h[5] - h[2] * h[2]) / d2),
    d1,
    d2,
  );
  const f = Math.sqrt(f0 * f1);
  return Number.isFinite(f) && f > 0 ? f : null;
}

const centered = (h: Homography, a: Gray, b: Gray): Homography =>
  multiplyH(
    [1, 0, -b.width / 2, 0, 1, -b.height / 2, 0, 0, 1],
    multiplyH(h, [1, 0, a.width / 2, 0, 1, a.height / 2, 0, 0, 1]),
  );

type Pair = { i: number; j: number; h: Homography; count: number };

/** Each pair of photos' features that describe the same place (`matchIndices`), `matched` told as each pair is. */
type Matched = { i: number; j: number; indices: [number, number][] };

function matchedPairs(found: Feature[][], matched: () => void): Matched[] {
  const out: Matched[] = [];
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      out.push({ i, j, indices: matchIndices(found[i], found[j]) });
      matched();
    }
  }
  return out;
}

/** How each pair of photos lines up under `model`: i's points to j's, at the places `found` has them; `fitted` told as each pair is. */
function pairs(
  matched: Matched[],
  found: Feature[][],
  model: Model,
  fitted: () => void,
): Pair[] {
  const out: Pair[] = [];
  for (const { i, j, indices } of matched) {
    const matches = indices.map(([a, b]) => ({
      ax: found[i][a].x,
      ay: found[i][a].y,
      bx: found[j][b].x,
      by: found[j][b].y,
    }));
    const fit = ransac(matches, model, { least: LEAST, seed: i * 31 + j });
    if (fit) out.push({ i, j, h: fit.h, count: fit.inliers.length });
    fitted();
  }
  return out;
}

/** Joins every photo it can to photo 0 by the best-matched pairs (a widest spanning tree). */
function join(count: number, found: Pair[]): (Homography | null)[] {
  const to: (Homography | null)[] = new Array(count).fill(null);
  to[0] = IDENTITY_H;
  for (;;) {
    let best: { child: number; h: Homography; count: number } | null = null;
    for (const pair of found) {
      const forward = to[pair.j] && !to[pair.i];
      const back = to[pair.i] && !to[pair.j];
      if (!forward && !back) continue;
      if (best && pair.count <= best.count) continue;
      if (forward) {
        best = {
          child: pair.i,
          h: multiplyH(to[pair.j] as Homography, pair.h),
          count: pair.count,
        };
      } else {
        const inverse = invertH(pair.h);
        if (!inverse) continue;
        best = {
          child: pair.j,
          h: multiplyH(to[pair.i] as Homography, inverse),
          count: pair.count,
        };
      }
    }
    if (!best) return to;
    to[best.child] = best.h;
  }
}

/** Whether a perspective plan bends a photo too far (a wide sweep): then a cylinder. */
function overbent(plan: PanoramaPlan): boolean {
  const reference = plan.sizes[0];
  for (const { index, h } of plan.placed) {
    const { width, height } = plan.sizes[index];
    const ends = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ];
    if (ends.some(([x, y]) => h[6] * x + h[7] * y + h[8] <= 0.1)) return true;
    const points = ends.map(([x, y]) => applyH(h, x, y));
    let area = 0;
    for (let k = 0; k < 4; k++) {
      const [x0, y0] = points[k];
      const [x1, y1] = points[(k + 1) % 4];
      area += x0 * y1 - x1 * y0;
    }
    const ratio = Math.abs(area / 2) / (width * height);
    if (ratio > 2 || ratio < 0.5) return true;
  }
  const { minX, maxX } = panoramaBounds(plan);
  return maxX - minX > reference.width * 3;
}

/**
 * The steps `planPanorama` tells: each photo's points found, each pair of
 * photos matched, and each pair fitted once for every model the layout
 * may try (a cylinder after a flat plan: twice).
 */
export const planSteps = (count: number, layout: PanoramaLayout) => {
  const pairs = (count * (count - 1)) / 2;
  const fits = layout === 'auto' || layout === 'cylindrical' ? 2 : 1;
  return count + pairs * (1 + fits);
};

/**
 * How `photos` (gray, all at one scale) stitch: where each lands in the
 * panorama, which matched none; `told` how many of its steps are done
 * (`planSteps`; all of them once it is planned, though `auto` may not
 * need its cylinder). Each pair is matched once, whatever the layout
 * tries; a cylinder fits the pairs again, at their places on it.
 */
export function planPanorama(
  photos: Gray[],
  layout: PanoramaLayout,
  told: (done: number) => void = () => {},
): PanoramaPlan {
  let done = 0;
  const step = () => told(++done);
  const planned = (plan: PanoramaPlan) => {
    const all = planSteps(photos.length, layout);
    if (done < all) told(all);
    return plan;
  };
  const sizes = photos.map(({ width, height }) => ({ width, height }));
  const found = photos.map((photo) => {
    const points = features(photo);
    step();
    return points;
  });
  const matched = matchedPairs(found, step);
  const make = (
    kind: Exclude<PanoramaLayout, 'auto'>,
    to: (Homography | null)[],
    focal: number | null,
  ): PanoramaPlan => ({
    layout: kind,
    focal,
    sizes,
    placed: to.flatMap((h, index) => (h ? [{ index, h }] : [])),
    dropped: to.flatMap((h, index) => (h ? [] : [index])),
  });
  if (layout === 'reposition') {
    return make(
      'reposition',
      join(photos.length, pairs(matched, found, 'similarity', step)),
      null,
    );
  }
  const flat = pairs(matched, found, 'homography', step);
  if (layout === 'perspective') {
    return make('perspective', join(photos.length, flat), null);
  }
  if (layout === 'auto') {
    const plan = make('perspective', join(photos.length, flat), null);
    if (!overbent(plan)) return planned(plan);
  }
  // The lens's focal length from the pairs; a usual phone's when none says.
  const focals = flat
    .map((pair) => focalOf(centered(pair.h, photos[pair.i], photos[pair.j])))
    .filter((f): f is number => f !== null)
    .sort((a, b) => a - b);
  const focal =
    focals.length > 0
      ? focals[Math.floor(focals.length / 2)]
      : Math.max(sizes[0].width, sizes[0].height) * 0.8;
  const wrapped = found.map((list, index) =>
    list.map((feature) => {
      const [x, y] = toCylinder(feature.x, feature.y, sizes[index], focal);
      return { ...feature, x, y };
    }),
  );
  return make(
    'cylindrical',
    join(photos.length, pairs(matched, wrapped, 'similarity', step)),
    focal,
  );
}

/** A plan for the same photos `factor` times larger. */
export function scalePlan(plan: PanoramaPlan, factor: number): PanoramaPlan {
  const k: Homography = [factor, 0, 0, 0, factor, 0, 0, 0, 1];
  const back: Homography = [1 / factor, 0, 0, 0, 1 / factor, 0, 0, 0, 1];
  return {
    ...plan,
    focal: plan.focal === null ? null : plan.focal * factor,
    sizes: plan.sizes.map(({ width, height }) => ({
      width: width * factor,
      height: height * factor,
    })),
    placed: plan.placed.map(({ index, h }) => ({
      index,
      h: multiplyH(k, multiplyH(h, back)),
    })),
  };
}

/** Where a photo's point lands in the panorama. */
function forward(plan: PanoramaPlan, placed: Placed, x: number, y: number) {
  const size = plan.sizes[placed.index];
  const [u, v] =
    plan.focal === null ? [x, y] : toCylinder(x, y, size, plan.focal);
  return applyH(placed.h, u, v);
}

/** The panorama's box, in the reference photo's pixels. */
export function panoramaBounds(plan: PanoramaPlan) {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const steps = 16;
  for (const placed of plan.placed) {
    const { width, height } = plan.sizes[placed.index];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      for (const [x, y] of [
        [t * width, 0],
        [t * width, height],
        [0, t * height],
        [width, t * height],
      ]) {
        const [px, py] = forward(plan, placed, x, y);
        if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
        minX = Math.min(minX, px);
        minY = Math.min(minY, py);
        maxX = Math.max(maxX, px);
        maxY = Math.max(maxY, py);
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

/** The size `stitch` makes the panorama at `scale`, before any crop. */
export function stitchSize(plan: PanoramaPlan, scale = 1) {
  const { minX, minY, maxX, maxY } = panoramaBounds(plan);
  return {
    width: Math.max(1, Math.ceil((maxX - minX) * scale - 1e-6)),
    height: Math.max(1, Math.ceil((maxY - minY) * scale - 1e-6)),
  };
}

/** From the panorama back to the photo, as one function per photo. */
function backward(plan: PanoramaPlan, placed: Placed) {
  const inverse = invertH(placed.h);
  const size = plan.sizes[placed.index];
  return (x: number, y: number): [number, number] | null => {
    if (!inverse) return null;
    const [u, v] = applyH(inverse, x, y);
    if (plan.focal === null) return [u, v];
    return fromCylinder(u, v, size, plan.focal);
  };
}

/** The largest box of `on` cells: the histogram of runs above each row. */
export function largestBox(on: Uint8Array, width: number, height: number) {
  const runs = new Int32Array(width);
  let best = { x: 0, y: 0, width: 0, height: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      runs[x] = on[y * width + x] ? runs[x] + 1 : 0;
    const stack: number[] = [];
    for (let x = 0; x <= width; x++) {
      const h = x < width ? runs[x] : 0;
      while (stack.length && runs[stack[stack.length - 1]] >= h) {
        const top = stack.pop() as number;
        const tall = runs[top];
        const left = stack.length ? stack[stack.length - 1] + 1 : 0;
        const wide = x - left;
        if (tall * wide > best.width * best.height) {
          best = { x: left, y: y - tall + 1, width: wide, height: tall };
        }
      }
      stack.push(x);
    }
  }
  return best;
}

/** The pixels asked of a part of a shot that lay outside it (inclusive), and whether any did. */
export type Seen = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  out: boolean;
};

/**
 * A shot, or the part of it a part of the panorama reads: columns `left`
 * to `left + cols` and rows `top` to `top + rows` of a `width` × `height`
 * shot (all of it, as `stitch` reads one). With `seen`, a pixel asked
 * for outside the part widens it and reads as 0: the caller reads the
 * part and what `seen` says, and does that work again (`stack/spilled.ts`).
 */
export type ShotPart = {
  data: ArrayLike<number>;
  width: number;
  height: number;
  left: number;
  top: number;
  cols: number;
  rows: number;
  seen?: Seen;
};

/** All of a shot, as `stitch` reads it. */
export const wholeShot = (photo: StitchPixels): ShotPart => ({
  data: photo.data,
  width: photo.width,
  height: photo.height,
  left: 0,
  top: 0,
  cols: photo.width,
  rows: photo.height,
});

function bilinear(shot: ShotPart, x: number, y: number, out: Float64Array) {
  const { width, height } = shot;
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(height - 1, Math.floor(y)));
  const x1 = Math.min(width - 1, x0 + 1);
  const y1 = Math.min(height - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));
  const { data, left, top, cols, seen } = shot;
  if (
    seen &&
    (x0 < left || y0 < top || x1 >= left + cols || y1 >= top + shot.rows)
  ) {
    if (x0 < seen.x0) seen.x0 = x0;
    if (y0 < seen.y0) seen.y0 = y0;
    if (x1 > seen.x1) seen.x1 = x1;
    if (y1 > seen.y1) seen.y1 = y1;
    seen.out = true;
    out.fill(0);
    return;
  }
  const r0 = (y0 - top) * cols - left;
  const r1 = (y1 - top) * cols - left;
  for (let c = 0; c < 3; c++) {
    const a = data[(r0 + x0) * 4 + c];
    const b = data[(r0 + x1) * 4 + c];
    const d = data[(r1 + x0) * 4 + c];
    const e = data[(r1 + x1) * 4 + c];
    const upper = a + (b - a) * tx;
    out[c] = upper + (d + (e - d) * tx - upper) * ty;
  }
}

const sampleGrid = (
  grid: Float32Array,
  w: number,
  h: number,
  x: number,
  y: number,
) => {
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(x)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(y)));
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = Math.max(0, Math.min(1, x - x0));
  const ty = Math.max(0, Math.min(1, y - y0));
  const top = grid[y0 * w + x0] + (grid[y0 * w + x1] - grid[y0 * w + x0]) * tx;
  const bottom =
    grid[y1 * w + x0] + (grid[y1 * w + x1] - grid[y1 * w + x0]) * tx;
  return top + (bottom - top) * ty;
};

/** The side of the grid the seams and exposures are worked out on. */
const GRID_SIDE = 512;

/**
 * Where a panorama `scale` times its planned size lies before any crop
 * (its full size and corner in the reference photo's pixels), how each
 * output pixel finds each placed photo, and the grid its seams and
 * exposures are worked out on (`gw` × `gh`, `g` cells a pixel).
 */
export type StitchLayout = {
  minX: number;
  minY: number;
  scale: number;
  width: number;
  height: number;
  maps: ((x: number, y: number) => [number, number] | null)[];
  g: number;
  gw: number;
  gh: number;
};

export function stitchLayout(plan: PanoramaPlan, scale = 1): StitchLayout {
  const { minX, minY } = panoramaBounds(plan);
  const { width, height } = stitchSize(plan, scale);
  const g = Math.min(1, GRID_SIDE / Math.max(width, height));
  return {
    minX,
    minY,
    scale,
    width,
    height,
    maps: plan.placed.map((placed) => backward(plan, placed)),
    g,
    gw: Math.max(2, Math.round(width * g)),
    gh: Math.max(2, Math.round(height * g)),
  };
}

/** The panorama point of an output pixel. */
export const toPanorama = (
  layout: StitchLayout,
  x: number,
  y: number,
): [number, number] => [
  layout.minX + x / layout.scale,
  layout.minY + y / layout.scale,
];

/** The output pixel a grid cell is worked out at. */
export const gridPixel = (
  layout: StitchLayout,
  x: number,
  y: number,
): [number, number] => [(x + 0.5) / layout.g - 0.5, (y + 0.5) / layout.g - 0.5];

/**
 * How far into each placed photo (`shots`, as `plan.placed`) each grid
 * cell of rows `from` to `to` (columns `left` to `right`) lies (`reach`,
 * 0 outside it) and how light it is there (`light`): what the seams and
 * exposures are worked out from.
 */
export function gridRows(
  layout: StitchLayout,
  shots: ShotPart[],
  reach: Float32Array[],
  light: Float32Array[],
  from: number,
  to: number,
  left = 0,
  right = layout.gw,
) {
  const { gw, maps } = layout;
  const color = new Float64Array(3);
  for (let y = from; y < to; y++) {
    for (let x = left; x < right; x++) {
      const [ox, oy] = gridPixel(layout, x, y);
      const [px, py] = toPanorama(layout, ox, oy);
      shots.forEach((photo, k) => {
        const at = maps[k](px, py);
        if (!at) return;
        const [sx, sy] = at;
        if (sx < 0 || sy < 0 || sx > photo.width - 1 || sy > photo.height - 1)
          return;
        const edge = Math.min(
          sx,
          photo.width - 1 - sx,
          sy,
          photo.height - 1 - sy,
        );
        reach[k][y * gw + x] =
          1e-3 + edge / (Math.min(photo.width, photo.height) / 2);
        bilinear(photo, sx, sy, color);
        light[k][y * gw + x] =
          0.299 * color[0] + 0.587 * color[1] + 0.114 * color[2];
      });
    }
  }
}

/** The seams' blend weights, each photo's gain and the box kept: what `stitchRows` makes the panorama with. */
export type StitchSeams = {
  masks: Float32Array[];
  gains: number[];
  box: { x: number; y: number; width: number; height: number };
};

/**
 * The seams from where each photo reaches (`gridRows`): each cell to the
 * photo furthest from its own edge there, blended across or cut sharp;
 * exposures evened out; and the box kept, the largest the photos fill
 * when cropped.
 */
export function stitchSeams(
  layout: StitchLayout,
  plan: PanoramaPlan,
  reach: Float32Array[],
  light: Float32Array[],
  { blend = true, crop = false } = {},
): StitchSeams {
  const { g, gw, gh, width: fullWidth, height: fullHeight } = layout;
  const count = plan.placed.length;
  // Each cell to the photo furthest from its own edge there: the seams.
  const masks = plan.placed.map(() => new Float32Array(gw * gh));
  for (let p = 0; p < gw * gh; p++) {
    let best = -1;
    for (let k = 0; k < count; k++) {
      if (reach[k][p] > 0 && (best < 0 || reach[k][p] > reach[best][p]))
        best = k;
    }
    if (best >= 0) masks[best][p] = 1;
  }
  if (blend) {
    const feather = Math.max(1, Math.min(gw, gh) * 0.03);
    for (let k = 0; k < count; k++) {
      boxBlur(masks[k], gw, gh, feather, 1);
      for (let p = 0; p < gw * gh; p++) if (!reach[k][p]) masks[k][p] = 0;
    }
  }
  // Evened out, this photo (the first) kept as it is: the others come to it.
  const even = blend ? evenOut(light, reach) : new Array(count).fill(1);
  const anchor = Math.max(
    0,
    plan.placed.findIndex((placed) => placed.index === 0),
  );
  const gains = even.map((gain) => gain / (even[anchor] || 1));

  let box = { x: 0, y: 0, width: fullWidth, height: fullHeight };
  if (crop) {
    // Cells every photo-covered neighbor of which is covered too.
    const on = new Uint8Array(gw * gh);
    for (let y = 1; y < gh - 1; y++) {
      for (let x = 1; x < gw - 1; x++) {
        let all = true;
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const p = (y + dy) * gw + x + dx;
          if (!reach.some((r) => r[p] > 0)) all = false;
        }
        on[y * gw + x] = all ? 1 : 0;
      }
    }
    const cells = largestBox(on, gw, gh);
    if (cells.width && cells.height) {
      const x = Math.ceil(cells.x / g);
      const y = Math.ceil(cells.y / g);
      box = {
        x,
        y,
        width: Math.max(
          1,
          Math.min(fullWidth - x, Math.floor(cells.width / g)),
        ),
        height: Math.max(
          1,
          Math.min(fullHeight - y, Math.floor(cells.height / g)),
        ),
      };
    }
  }
  return { masks, gains, box };
}

/**
 * The part `part` (in the kept box's pixels) of the panorama, row by row
 * into `out` (`part`'s size, RGBA): each pixel the blend of the photos
 * over it by the seams, or the first photo over it where the seams give
 * none, clear where no photo is.
 */
export function stitchRows(
  layout: StitchLayout,
  shots: ShotPart[],
  { masks, gains, box }: StitchSeams,
  part: { x: number; y: number; width: number; height: number },
  out: { [index: number]: number },
) {
  const { g, gw, gh, maps } = layout;
  const count = shots.length;
  const color = new Float64Array(3);
  const sum = new Float64Array(3);
  for (let y = part.y; y < part.y + part.height; y++) {
    for (let x = part.x; x < part.x + part.width; x++) {
      const ox = box.x + x;
      const oy = box.y + y;
      const [px, py] = toPanorama(layout, ox, oy);
      const gx = ox * g - 0.5;
      const gy = oy * g - 0.5;
      sum.fill(0);
      let total = 0;
      let fallback = -1;
      let fx = 0;
      let fy = 0;
      for (let k = 0; k < count; k++) {
        const at = maps[k](px, py);
        if (!at) continue;
        const photo = shots[k];
        const [sx, sy] = at;
        if (
          sx < -0.5 ||
          sy < -0.5 ||
          sx > photo.width - 0.5 ||
          sy > photo.height - 0.5
        )
          continue;
        const weight = sampleGrid(masks[k], gw, gh, gx, gy);
        if (fallback < 0) {
          fallback = k;
          fx = sx;
          fy = sy;
        }
        if (weight <= 1e-4) continue;
        bilinear(photo, sx, sy, color);
        const w = weight * gains[k];
        sum[0] += color[0] * w;
        sum[1] += color[1] * w;
        sum[2] += color[2] * w;
        total += weight;
      }
      const at = ((y - part.y) * part.width + (x - part.x)) * 4;
      if (total > 0) {
        out[at] = sum[0] / total;
        out[at + 1] = sum[1] / total;
        out[at + 2] = sum[2] / total;
        out[at + 3] = 255;
      } else if (fallback >= 0) {
        bilinear(shots[fallback], fx, fy, color);
        out[at] = color[0] * gains[fallback];
        out[at + 1] = color[1] * gains[fallback];
        out[at + 2] = color[2] * gains[fallback];
        out[at + 3] = 255;
      }
    }
  }
}

/**
 * The panorama of `photos` (as `plan` says, at their own scale) `scale`
 * times its size: blended across the seams with exposures evened out, or
 * cut sharp at them; cropped to the largest box the photos fill, or with
 * the clear around them. Bytes come back rounded and clipped; levels
 * neither. (`stack/spilled.ts` makes the same panorama a band at a time,
 * for one larger than memory.)
 */
export function stitch<T extends StitchPixels>(
  photos: T[],
  plan: PanoramaPlan,
  { scale = 1, blend = true, crop = false } = {},
): T {
  const layout = stitchLayout(plan, scale);
  const shots = plan.placed.map((placed) => wholeShot(photos[placed.index]));
  const reach = shots.map(() => new Float32Array(layout.gw * layout.gh));
  const light = shots.map(() => new Float32Array(layout.gw * layout.gh));
  gridRows(layout, shots, reach, light, 0, layout.gh);
  const seams = stitchSeams(layout, plan, reach, light, { blend, crop });
  const { width, height } = seams.box;
  const out = likeData(photos[0], width * height * 4);
  stitchRows(layout, shots, seams, { x: 0, y: 0, width, height }, out);
  return { data: out, width, height } as T;
}

/**
 * A gain for each photo so their overlaps agree in light, kept near 1
 * (Brown and Lowe: σN 10 levels of 255, σg 0.5: a shot is brought to its neighbors more than kept as it was).
 */
export function evenOut(
  light: Float32Array[],
  reach: Float32Array[],
): number[] {
  const n = light.length;
  const noise = 1 / 100;
  const keep = 1 / 0.25;
  const a = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      let count = 0;
      let li = 0;
      let lj = 0;
      for (let p = 0; p < light[i].length; p++) {
        if (reach[i][p] > 0 && reach[j][p] > 0) {
          count++;
          li += light[i][p];
          lj += light[j][p];
        }
      }
      if (!count) continue;
      li /= count;
      lj /= count;
      a[i][i] += count * (li * li * noise + keep);
      a[i][j] -= count * li * lj * noise;
      b[i] += count * keep;
    }
  }
  for (let i = 0; i < n; i++) {
    if (a[i][i] === 0) {
      a[i][i] = 1;
      b[i] = 1;
    }
  }
  return solve(a, b) ?? new Array(n).fill(1);
}
