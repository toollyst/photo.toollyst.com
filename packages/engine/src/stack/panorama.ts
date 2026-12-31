import { boxBlur } from '../core/pixels/box-blur';
import type { LevelPixels } from '../retouch/pixels';
import {
  type Camera,
  camerasOf,
  pixelOf,
  rayOf,
  rotationOf,
  type Shared,
  turned,
} from './cameras';
import { type Feature, features, type Gray, matchFeatures } from './features';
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
import { differences, seamLabels } from './seams';

/*
 * Photoshop's Photomerge: photos that overlap stitched into one picture.
 * Each pair's shared points (`features.ts`) give how one lands on the other
 * (`homography.ts`), and all of them together how the camera stood for each
 * shot (`cameras.ts`), upright. Perspective keeps straight lines straight (a
 * flat scene, a few shots); cylindrical wraps the scene round a cylinder, so
 * a wide sweep doesn't stretch at its ends; spherical round a sphere, for
 * rows of shots above each other; reposition only moves, turns and scales.
 * The photos are evened out in exposure (Brown and Lowe's gain
 * compensation) and meet where they show the same, round what moved
 * (`seams.ts`): their finest detail within a hair of the seam, broad light
 * and color far across it. The clear around may be cropped off. Pure:
 * pixels in, pixels out.
 */

export type PanoramaLayout =
  | 'auto'
  | 'perspective'
  | 'cylindrical'
  | 'spherical'
  | 'reposition';

export type Placed = {
  /** Which photo. */
  index: number;
  /** From the photo to the panorama, where that is all there is to it. */
  h?: Homography;
  /** How the camera stood for it, else. */
  camera?: Camera;
};

export type PanoramaPlan = {
  layout: Exclude<PanoramaLayout, 'auto'>;
  /** The panorama's pixels to a radian ahead (its cameras' focal length); null for photos only moved. */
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

/** How each pair of photos lines up under `model`: i's points to j's. */
function pairs(found: Feature[][], model: Model): Shared[] {
  const out: Shared[] = [];
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) {
      const matches = matchFeatures(found[i], found[j]);
      const fit = ransac(matches, model, { least: LEAST, seed: i * 31 + j });
      if (fit) out.push({ i, j, ...fit });
    }
  }
  return out;
}

/** Joins every photo it can to photo 0 by the best-matched pairs (a widest spanning tree). */
function join(count: number, found: Shared[]): (Homography | null)[] {
  const to: (Homography | null)[] = new Array(count).fill(null);
  to[0] = IDENTITY_H;
  for (;;) {
    let best: { child: number; h: Homography; count: number } | null = null;
    for (const pair of found) {
      const forward = to[pair.j] && !to[pair.i];
      const back = to[pair.i] && !to[pair.j];
      if (!forward && !back) continue;
      const { length } = pair.inliers;
      if (best && length <= best.count) continue;
      if (forward) {
        best = {
          child: pair.i,
          h: multiplyH(to[pair.j] as Homography, pair.h),
          count: length,
        };
      } else {
        const inverse = invertH(pair.h);
        if (!inverse) continue;
        best = {
          child: pair.j,
          h: multiplyH(to[pair.i] as Homography, inverse),
          count: length,
        };
      }
    }
    if (!best) return to;
    to[best.child] = best.h;
  }
}

/** Whether a perspective plan bends a photo too far (a wide sweep). */
function overbent(plan: PanoramaPlan): boolean {
  for (const placed of plan.placed) {
    const { width, height } = plan.sizes[placed.index];
    const points = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ].map(([x, y]) => forward(plan, placed, x, y));
    let area = 0;
    for (let k = 0; k < 4; k++) {
      const from = points[k];
      const to = points[(k + 1) % 4];
      if (!from || !to) return true;
      area += from[0] * to[1] - to[0] * from[1];
    }
    const ratio = Math.abs(area / 2) / (width * height);
    if (ratio > 1.6 || ratio < 0.6) return true;
  }
  const { minX, maxX } = panoramaBounds(plan);
  return maxX - minX > plan.sizes[0].width * 3;
}

/** The most a scene is above and below the middle, in degrees, for a cylinder: past it, it stretches. */
const TALLEST = 50;

/** Whether the shots reach too far up or down for a cylinder. */
function tooTall(plan: PanoramaPlan): boolean {
  const { minY, maxY } = panoramaBounds({ ...plan, layout: 'spherical' });
  const most = (TALLEST / 180) * Math.PI * (plan.focal ?? 1);
  return minY < -most || maxY > most;
}

/** Shared points' rays further apart than this on average, in pixels: the camera moved, not only turned. */
const TURNED_WITHIN = 4;

/**
 * How `photos` (gray, all at one scale) stitch: where each lands in the
 * panorama, which matched none.
 */
export function planPanorama(
  photos: Gray[],
  layout: PanoramaLayout,
): PanoramaPlan {
  const sizes = photos.map(({ width, height }) => ({ width, height }));
  const found = photos.map((photo) => features(photo));
  const make = (
    kind: Exclude<PanoramaLayout, 'auto'>,
    placed: (Omit<Placed, 'index'> | null)[],
    focal: number | null = null,
  ): PanoramaPlan => ({
    layout: kind,
    focal,
    sizes,
    placed: placed.flatMap((each, index) => (each ? [{ index, ...each }] : [])),
    dropped: placed.flatMap((each, index) => (each ? [] : [index])),
  });
  const moved = (to: (Homography | null)[]) =>
    to.map((h) => (h ? { h } : null));
  if (layout === 'reposition') {
    return make(
      'reposition',
      moved(join(photos.length, pairs(found, 'similarity'))),
    );
  }
  const flat = pairs(found, 'homography');
  // The lens's focal length from the pairs; a usual phone's when none says.
  const focals = flat
    .map((pair) => focalOf(centered(pair.h, photos[pair.i], photos[pair.j])))
    .filter((f): f is number => f !== null)
    .sort((a, b) => a - b);
  const guess =
    focals.length > 0
      ? focals[Math.floor(focals.length / 2)]
      : Math.max(sizes[0].width, sizes[0].height) * 0.8;
  const { cameras, error } = camerasOf(photos.length, flat, sizes, guess);
  const known = cameras.filter((camera) => camera !== null);
  if (known.length > 1 && error > TURNED_WITHIN) {
    // It walked along: each photo laid on the next, as they match best.
    return make('perspective', moved(join(photos.length, flat)));
  }
  const all = known.map(({ focal }) => focal).sort((a, b) => a - b);
  const focal = all[Math.floor(all.length / 2)] ?? guess;
  const standing = (kind: Exclude<PanoramaLayout, 'auto'>) =>
    make(
      kind,
      cameras.map((camera) => (camera ? { camera } : null)),
      focal,
    );
  if (layout !== 'auto') return standing(layout);
  const plan = standing('perspective');
  if (!overbent(plan)) return plan;
  const round = standing('cylindrical');
  return tooTall(round) ? standing('spherical') : round;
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
    placed: plan.placed.map(({ index, h, camera }) => ({
      index,
      ...(h ? { h: multiplyH(k, multiplyH(h, back)) } : {}),
      ...(camera
        ? { camera: { ...camera, focal: camera.focal * factor } }
        : {}),
    })),
  };
}

/** A plan with its horizon turned by `degrees`, clockwise. */
export function tilted(plan: PanoramaPlan, degrees: number): PanoramaPlan {
  if (!degrees) return plan;
  const angle = (degrees * Math.PI) / 180;
  const back = rotationOf([0, 0, -angle]);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    ...plan,
    placed: plan.placed.map((placed) => ({
      ...placed,
      ...(placed.camera
        ? {
            camera: {
              ...placed.camera,
              r: multiplyH(placed.camera.r, back),
            },
          }
        : {}),
      ...(placed.h
        ? { h: multiplyH([c, -s, 0, s, c, 0, 0, 0, 1], placed.h) }
        : {}),
    })),
  };
}

/** Where a direction of the scene (x right, y down, z ahead) lands in the panorama; null behind a flat one. */
function landing(
  { layout, focal }: Pick<PanoramaPlan, 'layout' | 'focal'>,
  x: number,
  y: number,
  z: number,
): [number, number] | null {
  const f = focal ?? 1;
  if (layout === 'cylindrical') {
    return [f * Math.atan2(x, z), (f * y) / Math.hypot(x, z)];
  }
  if (layout === 'spherical') {
    return [f * Math.atan2(x, z), f * Math.atan2(y, Math.hypot(x, z))];
  }
  return z <= 1e-3 ? null : [(f * x) / z, (f * y) / z];
}

/** Where a photo's point lands in the panorama; null when it can't. */
function forward(
  plan: PanoramaPlan,
  { index, h, camera }: Placed,
  x: number,
  y: number,
): [number, number] | null {
  if (!camera) return h ? applyH(h, x, y) : null;
  const { r } = camera;
  const [a, b, c] = rayOf(x, y, plan.sizes[index], camera);
  // Back from the camera to the scene: the rotation's rows turned to columns.
  return landing(
    plan,
    r[0] * a + r[3] * b + r[6] * c,
    r[1] * a + r[4] * b + r[7] * c,
    r[2] * a + r[5] * b + r[8] * c,
  );
}

/** Whether a shot shows straight up (-1) or down (1). */
function showsPole(plan: PanoramaPlan, { index, camera }: Placed, way: number) {
  if (!camera) return false;
  const [x, y, z] = turned(camera.r, [0, way, 0]);
  if (z <= 1e-6) return false;
  const size = plan.sizes[index];
  const [px, py] = pixelOf(x / z, y / z, size, camera);
  return px >= 0 && py >= 0 && px <= size.width && py <= size.height;
}

/** The panorama's box, in its own pixels. */
export function panoramaBounds(plan: PanoramaPlan) {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const steps = 32;
  const half = Math.PI * (plan.focal ?? 1);
  for (const placed of plan.placed) {
    const { width, height } = plan.sizes[placed.index];
    for (let k = 0; k <= steps; k++) {
      const t = k / steps;
      for (const [x, y] of [
        [t * width, 0],
        [t * width, height],
        [0, t * height],
        [width, t * height],
        // A sweep's top is at its shots' middles, not on their corners.
        [t * width, height / 2],
      ]) {
        const at = forward(plan, placed, x, y);
        if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) continue;
        minX = Math.min(minX, at[0]);
        minY = Math.min(minY, at[1]);
        maxX = Math.max(maxX, at[0]);
        maxY = Math.max(maxY, at[1]);
      }
    }
    if (plan.layout !== 'spherical') continue;
    for (const way of [-1, 1]) {
      if (!showsPole(plan, placed, way)) continue;
      minX = -half;
      maxX = half;
      if (way < 0) minY = -half / 2;
      else maxY = half / 2;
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
function backward(plan: PanoramaPlan, { index, h, camera }: Placed) {
  if (!camera) {
    const inverse = h ? invertH(h) : null;
    return (x: number, y: number): [number, number] | null =>
      inverse ? applyH(inverse, x, y) : null;
  }
  const size = plan.sizes[index];
  const { r } = camera;
  const f = plan.focal ?? 1;
  const { layout } = plan;
  return (u: number, v: number): [number, number] | null => {
    let x = u;
    let y = v;
    let z = f;
    if (layout === 'cylindrical') {
      x = Math.sin(u / f);
      y = v / f;
      z = Math.cos(u / f);
    } else if (layout === 'spherical') {
      const flat = Math.cos(v / f);
      x = flat * Math.sin(u / f);
      y = Math.sin(v / f);
      z = flat * Math.cos(u / f);
    }
    const depth = r[6] * x + r[7] * y + r[8] * z;
    if (depth <= 1e-6) return null;
    const at = pixelOf(
      (r[0] * x + r[1] * y + r[2] * z) / depth,
      (r[3] * x + r[4] * y + r[5] * z) / depth,
      size,
      camera,
    );
    return Number.isNaN(at[0]) ? null : at;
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

/** Reads pixel columns `x0`–`x1` and rows `y0`–`y1` lie in `shot`'s part; notes them when not. */
function isHeld(
  shot: ShotPart,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
) {
  const { left, top, cols, rows, seen } = shot;
  if (
    !seen ||
    (x0 >= left && y0 >= top && x1 < left + cols && y1 < top + rows)
  ) {
    return true;
  }
  if (x0 < seen.x0) seen.x0 = x0;
  if (y0 < seen.y0) seen.y0 = y0;
  if (x1 > seen.x1) seen.x1 = x1;
  if (y1 > seen.y1) seen.y1 = y1;
  seen.out = true;
  return false;
}

/** The mean color of a shot's box of pixels round (`x`, `y`), `radius` each way. */
function meanColor(
  shot: ShotPart,
  x: number,
  y: number,
  radius: number,
  out: Float64Array,
) {
  const { width, height, data, left, top, cols } = shot;
  const x0 = Math.max(0, Math.min(width - 1, Math.round(x) - radius));
  const y0 = Math.max(0, Math.min(height - 1, Math.round(y) - radius));
  const x1 = Math.max(0, Math.min(width - 1, Math.round(x) + radius));
  const y1 = Math.max(0, Math.min(height - 1, Math.round(y) + radius));
  out.fill(0);
  if (!isHeld(shot, x0, y0, x1, y1)) return;
  // Every pixel of a small box; of a larger one, some four across.
  const step = Math.max(1, Math.floor((2 * radius + 1) / 4));
  let count = 0;
  for (let py = y0; py <= y1; py += step) {
    for (let px = x0; px <= x1; px += step) {
      const at = ((py - top) * cols + px - left) * 4;
      out[0] += data[at];
      out[1] += data[at + 1];
      out[2] += data[at + 2];
      count++;
    }
  }
  for (let c = 0; c < 3; c++) out[c] /= count;
}

/** How much each of the four pixels round a place counts, `t` past the second (Catmull–Rom). */
function cubic(t: number, out: Float64Array) {
  const t2 = t * t;
  const t3 = t2 * t;
  out[0] = (-t3 + 2 * t2 - t) / 2;
  out[1] = (3 * t3 - 5 * t2 + 2) / 2;
  out[2] = (-3 * t3 + 4 * t2 + t) / 2;
  out[3] = (t3 - t2) / 2;
}

const across = new Float64Array(4);
const down = new Float64Array(4);

/** A shot's color at a place between its pixels, as sharp as they are (bicubic). */
function colorAt(shot: ShotPart, x: number, y: number, out: Float64Array) {
  const { width, height, data, left, top, cols } = shot;
  const fx = Math.max(0, Math.min(width - 1, x));
  const fy = Math.max(0, Math.min(height - 1, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  out.fill(0);
  if (
    !isHeld(
      shot,
      Math.max(0, x0 - 1),
      Math.max(0, y0 - 1),
      Math.min(width - 1, x0 + 2),
      Math.min(height - 1, y0 + 2),
    )
  ) {
    return;
  }
  cubic(fx - x0, across);
  cubic(fy - y0, down);
  for (let j = 0; j < 4; j++) {
    const row =
      (Math.max(0, Math.min(height - 1, y0 - 1 + j)) - top) * cols - left;
    for (let i = 0; i < 4; i++) {
      const at = (row + Math.max(0, Math.min(width - 1, x0 - 1 + i))) * 4;
      const w = across[i] * down[j];
      out[0] += data[at] * w;
      out[1] += data[at + 1] * w;
      out[2] += data[at + 2] * w;
    }
  }
}

/** The side of the grid the seams and exposures are worked out on. */
const GRID_SIDE = 1024;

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

/** `gridRows` of the placed photo `k` alone, all of it at hand. */
export function gridOf(
  layout: StitchLayout,
  k: number,
  photo: StitchPixels,
): { reach: Float32Array; color: Float32Array } {
  const reach = new Float32Array(layout.gw * layout.gh);
  const color = new Float32Array(layout.gw * layout.gh * 3);
  const alone = { ...layout, maps: [layout.maps[k]] };
  gridRows(alone, [wholeShot(photo)], [reach], [color], 0, layout.gh);
  return { reach, color };
}

/**
 * How far into each placed photo (`shots`, as `plan.placed`) each grid
 * cell of rows `from` to `to` (columns `left` to `right`) lies (`reach`,
 * 0 outside it) and its color there (`colors`, three a cell): what the
 * seams and exposures are worked out from.
 */
export function gridRows(
  layout: StitchLayout,
  shots: ShotPart[],
  reach: Float32Array[],
  colors: Float32Array[],
  from: number,
  to: number,
  left = 0,
  right = layout.gw,
) {
  const { gw, maps, g } = layout;
  // The pixels a cell stands for, near enough: shots are about as large there.
  const radius = Math.max(0, Math.round((1 / g - 1) / 2));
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
        meanColor(photo, sx, sy, radius, color);
        colors[k].set(color, (y * gw + x) * 3);
      });
    }
  }
}

/** The seams' blend weights, each photo's gain, what is broad of the picture, and the box kept: what `stitchRows` makes the panorama with. */
export type StitchSeams = {
  /** How much each shot counts of its fine detail. */
  masks: Float32Array[];
  /** The shots that count round each cell and the ones after it, `NEAR` a cell; -1: no more. */
  near: Int16Array;
  gains: number[];
  /**
   * Each shot without its fine detail, and the panorama without any: its
   * broader bands, each by its own blend. Null: cut sharp at the seams.
   */
  broad: { soft: Float32Array[]; base: Float32Array } | null;
  box: Box;
};

/** The seams of a part of the panorama: the cells it reads of them (`grid`), and those of the shots that count there. */
export type PartSeams = StitchSeams & { grid: Box };

type Box = { x: number; y: number; width: number; height: number };

/** The cells the part `part` (in the kept box's pixels) reads. */
function cellsOf(
  { g, gw, gh }: Pick<StitchLayout, 'g' | 'gw' | 'gh'>,
  box: Box,
  part: Box,
): Box {
  // Whole blocks are gone by, and the cells past the last.
  const at = (v: number, most: number) =>
    Math.max(0, Math.min(most - 1, Math.floor(v)));
  const x0 = at((box.x + part.x - BLOCK) * g - 1, gw);
  const y0 = at((box.y + part.y - BLOCK) * g - 1, gh);
  const x1 = at((box.x + part.x + part.width + BLOCK) * g + 2, gw);
  const y1 = at((box.y + part.y + part.height + BLOCK) * g + 2, gh);
  return { x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** The shots that count in the part `part`: what is seen there is theirs, but for a place past the last cell of one. */
export function shotsIn(
  layout: Pick<StitchLayout, 'g' | 'gw' | 'gh'>,
  { near, box }: Pick<StitchSeams, 'near' | 'box'>,
  part: Box,
): Set<number> {
  const { x, y, width, height } = cellsOf(layout, box, part);
  const who = new Set<number>();
  for (let row = y; row < y + height; row++) {
    const from = (row * layout.gw + x) * NEAR;
    for (let j = from; j < from + width * NEAR; j++) {
      if (near[j] >= 0) who.add(near[j]);
    }
  }
  return who;
}

/** What `stitchRows` reads of the seams for the part `part`, of the shots `isRead`, on its own: a copy, for another thread. */
export function partSeams(
  layout: Pick<StitchLayout, 'g' | 'gw' | 'gh'>,
  seams: StitchSeams,
  part: Box,
  isRead: (shot: number) => boolean = () => true,
): PartSeams {
  const grid = cellsOf(layout, seams.box, part);
  const cut = <Values extends Float32Array | Int16Array>(
    values: Values,
    channels: number,
  ): Values => {
    const span = grid.width * channels;
    const out = values.slice(0, span * grid.height) as Values;
    for (let y = 0; y < grid.height; y++) {
      const from = ((grid.y + y) * layout.gw + grid.x) * channels;
      out.set(values.subarray(from, from + span), y * span);
    }
    return out;
  };
  const near = cut(seams.near, NEAR);
  const who = shotsIn(layout, seams, part);
  const none = new Float32Array(0);
  return {
    grid,
    near,
    masks: seams.masks.map((mask, k) => (who.has(k) ? cut(mask, 1) : none)),
    gains: seams.gains,
    broad: seams.broad && {
      // A place no shot counts for shows whichever is there.
      soft: seams.broad.soft.map((soft, k) =>
        isRead(k) ? cut(soft, 3) : none,
      ),
      base: cut(seams.broad.base, 3),
    },
    box: seams.box,
  };
}

/** The most shots a place's fine detail comes from. */
const NEAR = 4;

/**
 * How far each band of detail is blended, in shares of the grid's longer
 * side. The broadest, no more than light, goes from shot to shot over all
 * they share: each as much as a place is inside it.
 */
const BANDS = [0.006, 0.02, 0.04];
/** A shot's say fades over this share of the way in from its own edge. */
const EDGE = 0.06;

/** `values` (`channels` a cell) blurred over `radius` cells: a wide blur on a smaller copy, where it is as smooth. */
function blurred(
  values: Float32Array,
  channels: number,
  gw: number,
  gh: number,
  radius: number,
): Float32Array {
  const by = Math.floor(radius / 4);
  if (by < 2) {
    boxBlur(values, gw, gh, radius, channels);
    return values;
  }
  const w = Math.ceil(gw / by);
  const h = Math.ceil(gh / by);
  const small = new Float32Array(w * h * channels);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const x1 = Math.min(gw, (x + 1) * by);
      const y1 = Math.min(gh, (y + 1) * by);
      const count = (x1 - x * by) * (y1 - y * by);
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let j = y * by; j < y1; j++) {
          for (let i = x * by; i < x1; i++) {
            sum += values[(j * gw + i) * channels + c];
          }
        }
        small[(y * w + x) * channels + c] = sum / count;
      }
    }
  }
  boxBlur(small, w, h, radius / by, channels);
  const out = new Float32Array(values.length);
  // Cells of the copy lie `by` apart whatever its last ones hold.
  for (let y = 0; y < gh; y++) {
    const fy = Math.max(0, Math.min(h - 1, (y + 0.5) / by - 0.5));
    const y0 = Math.floor(fy);
    const below = Math.min(h - 1, y0 + 1) * w;
    const ty = fy - y0;
    for (let x = 0; x < gw; x++) {
      const fx = Math.max(0, Math.min(w - 1, (x + 0.5) / by - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      for (let c = 0; c < channels; c++) {
        const top =
          small[(y0 * w + x0) * channels + c] * (1 - tx) +
          small[(y0 * w + x1) * channels + c] * tx;
        const bottom =
          small[(below + x0) * channels + c] * (1 - tx) +
          small[(below + x1) * channels + c] * tx;
        out[(y * gw + x) * channels + c] = top + (bottom - top) * ty;
      }
    }
  }
  return out;
}

/** Boxes of cells begin and end on these, where every smaller copy a blur works on has a cell's edge. */
const EVEN = 60;

/** The cells `on` with a few clear ones round them, on `EVEN`: a blur in it is the one in all of the grid. */
function boundsOf(on: Float32Array, gw: number, gh: number): Box {
  let x0 = gw;
  let y0 = gh;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      if (!on[y * gw + x]) continue;
      if (x < x0) x0 = x;
      if (x >= x1) x1 = x + 1;
      if (y < y0) y0 = y;
      y1 = y + 1;
    }
  }
  if (x1 <= x0) return { x: 0, y: 0, width: 0, height: 0 };
  const from = (v: number) => Math.max(0, Math.floor((v - 3) / EVEN) * EVEN);
  const to = (v: number, most: number) =>
    Math.min(most, Math.ceil((v + 3) / EVEN) * EVEN);
  const x = from(x0);
  const y = from(y0);
  return { x, y, width: to(x1, gw) - x, height: to(y1, gh) - y };
}

/** `values` blurred in `box` alone, nothing outside it. */
function blurredIn(
  values: Float32Array,
  channels: number,
  gw: number,
  box: Box,
  radius: number,
): Float32Array {
  const out = new Float32Array(values.length);
  if (!box.width) return out;
  const span = box.width * channels;
  const part = new Float32Array(span * box.height);
  const at = (y: number) => ((box.y + y) * gw + box.x) * channels;
  for (let y = 0; y < box.height; y++) {
    part.set(values.subarray(at(y), at(y) + span), y * span);
  }
  const soft = blurred(part, channels, box.width, box.height, radius);
  for (let y = 0; y < box.height; y++) {
    out.set(soft.subarray(y * span, (y + 1) * span), at(y));
  }
  return out;
}

/** Colors smoothed over `radius` cells from the cells `on` (in `box`) alone, a little into the clear round them too. */
function smoothed(
  colors: Float32Array,
  on: Float32Array,
  gw: number,
  box: Box,
  radius: number,
): Float32Array {
  const share = blurredIn(on, 1, gw, box, radius);
  // Colors are nothing where the shot isn't (`gridRows`).
  const out = blurredIn(colors, 3, gw, box, radius);
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let p = y * gw + box.x; p < y * gw + box.x + box.width; p++) {
      const by = share[p] > 1e-4 ? 1 / share[p] : 0;
      for (let c = 0; c < 3; c++) out[p * 3 + c] *= by;
    }
  }
  return out;
}

/** Each cell's weights made to add up to one, where any shot is. */
function evenly(weights: Float32Array[]) {
  for (let p = 0; p < weights[0].length; p++) {
    let sum = 0;
    for (const w of weights) sum += w[p];
    if (sum > 1e-9) for (const w of weights) w[p] /= sum;
  }
}

/** Colors carried a few cells into the clear round the picture, for what lies between its last cells and them. */
function spread(
  base: Float32Array,
  on: Float32Array[],
  gw: number,
  gh: number,
) {
  const known = new Uint8Array(gw * gh);
  for (const each of on) {
    for (let p = 0; p < known.length; p++) if (each[p]) known[p] = 1;
  }
  for (let round = 0; round < 2; round++) {
    const next = Uint8Array.from(known);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const p = y * gw + x;
        if (known[p]) continue;
        let count = 0;
        for (const q of [
          x > 0 ? p - 1 : p,
          x < gw - 1 ? p + 1 : p,
          y > 0 ? p - gw : p,
          y < gh - 1 ? p + gw : p,
        ]) {
          if (!known[q]) continue;
          count++;
          for (let c = 0; c < 3; c++) {
            base[p * 3 + c] += (base[q * 3 + c] - base[p * 3 + c]) / count;
          }
        }
        if (count) next[p] = 1;
      }
    }
    known.set(next);
  }
}

/** Which shots count in each cell or the ones right of and below it, the most first (`StitchSeams.near`). */
function nearest(masks: Float32Array[], gw: number, gh: number): Int16Array {
  const out = new Int16Array(gw * gh * NEAR).fill(-1);
  const said = new Float32Array(NEAR);
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++) {
      const p = y * gw + x;
      const right = x < gw - 1 ? 1 : 0;
      const below = y < gh - 1 ? gw : 0;
      said.fill(0);
      for (let k = 0; k < masks.length; k++) {
        const m = masks[k];
        const most = Math.max(
          m[p],
          m[p + right],
          m[p + below],
          m[p + below + right],
        );
        if (most <= 0) continue;
        let at = NEAR;
        while (at > 0 && said[at - 1] < most) at--;
        for (let j = NEAR - 1; j > at; j--) {
          said[j] = said[j - 1];
          out[p * NEAR + j] = out[p * NEAR + j - 1];
        }
        if (at < NEAR) {
          said[at] = most;
          out[p * NEAR + at] = k;
        }
      }
    }
  }
  return out;
}

/**
 * The seams from where each photo reaches and what it shows (`gridRows`):
 * round what moved (`seams.ts`), blended across or cut sharp; exposures
 * evened out; and the box kept, the largest the photos fill when cropped.
 */
export function stitchSeams(
  layout: StitchLayout,
  plan: PanoramaPlan,
  reach: Float32Array[],
  colors: Float32Array[],
  { blend = true, crop = false } = {},
): StitchSeams {
  const { g, gw, gh, width: fullWidth, height: fullHeight } = layout;
  const count = plan.placed.length;
  const cells = gw * gh;
  // Evened out, this photo (the first) kept as it is: the others come to it.
  let gains: number[] = new Array(count).fill(1);
  if (blend) {
    const light = colors.map((color) => {
      const out = new Float32Array(cells);
      for (let p = 0; p < cells; p++) {
        out[p] =
          0.299 * color[p * 3] +
          0.587 * color[p * 3 + 1] +
          0.114 * color[p * 3 + 2];
      }
      return out;
    });
    const even = evenOut(light, reach);
    const anchor = Math.max(
      0,
      plan.placed.findIndex((placed) => placed.index === 0),
    );
    gains = even.map((gain) => gain / (even[anchor] || 1));
  }
  const on = reach.map((r) => r.map((v) => (v > 0 ? 1 : 0)));
  const boxes = on.map((each) => boundsOf(each, gw, gh));
  const radiusOf = (share: number) =>
    Math.max(1, Math.round((Math.max(gw, gh) * share) / 2));
  const soft = colors.map((color, k) =>
    smoothed(color, on[k], gw, boxes[k], radiusOf(BANDS[0])),
  );
  const labels = seamLabels(
    { gw, gh },
    reach,
    differences({ gw, gh }, reach, colors, soft, gains),
  );
  const masks = plan.placed.map((_, k) => {
    const mask = new Float32Array(cells);
    for (let p = 0; p < cells; p++) if (labels[p] === k) mask[p] = 1;
    return mask;
  });
  let broad: StitchSeams['broad'] = null;
  if (blend) {
    const base = new Float32Array(cells * 3);
    let before: Float32Array[] | null = null;
    for (const [b, share] of BANDS.entries()) {
      const radius = radiusOf(share);
      const weights = masks.map((mask, k) => {
        if (b === BANDS.length - 1) return reach[k].slice();
        const weight = blurredIn(mask, 1, gw, boxes[k], radius);
        for (let p = 0; p < cells; p++) {
          weight[p] *= Math.min(1, reach[k][p] / EDGE);
        }
        return weight;
      });
      evenly(weights);
      // What this band adds: its blend in place of the finer one's.
      weights.forEach((weight, k) => {
        const smooth = b
          ? smoothed(colors[k], on[k], gw, boxes[k], radius)
          : soft[k];
        const finer = before?.[k];
        for (let p = 0; p < cells; p++) {
          const by = (weight[p] - (finer?.[p] ?? 0)) * gains[k];
          if (!by) continue;
          for (let c = 0; c < 3; c++) base[p * 3 + c] += smooth[p * 3 + c] * by;
        }
      });
      before = weights;
    }
    spread(base, on, gw, gh);
    for (const mask of masks) boxBlur(mask, gw, gh, 1, 1);
    masks.forEach((mask, k) => {
      for (let p = 0; p < cells; p++) if (!reach[k][p]) mask[p] = 0;
    });
    evenly(masks);
    broad = { soft, base };
  }

  let box = { x: 0, y: 0, width: fullWidth, height: fullHeight };
  if (crop) {
    // Cells every photo-covered neighbor of which is covered too.
    const on = new Uint8Array(cells);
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
    const largest = largestBox(on, gw, gh);
    if (largest.width && largest.height) {
      const x = Math.ceil(largest.x / g);
      const y = Math.ceil(largest.y / g);
      box = {
        x,
        y,
        width: Math.max(
          1,
          Math.min(fullWidth - x, Math.floor(largest.width / g)),
        ),
        height: Math.max(
          1,
          Math.min(fullHeight - y, Math.floor(largest.height / g)),
        ),
      };
    }
  }
  return { masks, near: nearest(masks, gw, gh), gains, broad, box };
}

/**
 * Where a panorama's pixels land in a shot is worked out this many pixels
 * apart and followed straight between: a hundredth of a pixel off at most.
 */
const BLOCK = 16;

/**
 * The part `part` (in the kept box's pixels) of the panorama into `out`
 * (`part`'s size, RGBA), a block at a time: the shots' fine detail by the
 * seams over what is broad, already blended; the first photo over a place
 * where the seams give none, clear where no photo is. A pixel comes out
 * the same whatever part it is in: blocks lie on the box's own grid.
 */
export function stitchRows(
  layout: StitchLayout,
  shots: ShotPart[],
  { masks, near, gains, broad, box, grid: held }: StitchSeams & { grid?: Box },
  part: { x: number; y: number; width: number; height: number },
  out: { [index: number]: number },
) {
  const { g, gw, gh, maps } = layout;
  // The cells in hand: all, or those round the part.
  const grid = held ?? { x: 0, y: 0, width: gw, height: gh };
  const count = BLOCK * BLOCK;
  const color = new Float64Array(3);
  const sums = new Float64Array(count * 3);
  const totals = new Float64Array(count);
  // Of each pixel of a block: its cell, the ones right of and below it, and how far between.
  const cells = new Int32Array(count);
  const tx = new Float64Array(count);
  const ty = new Float64Array(count);
  const between = (
    values: Float32Array,
    channels: number,
    c: number,
    n: number,
  ) => {
    const p = cells[n];
    const right = (p % grid.width) + grid.x < gw - 1 ? 1 : 0;
    const below = Math.floor(p / grid.width) + grid.y < gh - 1 ? grid.width : 0;
    const a = values[p * channels + c];
    const b = values[(p + right) * channels + c];
    const d = values[(p + below) * channels + c];
    const e = values[(p + below + right) * channels + c];
    const top = a + (b - a) * tx[n];
    return top + (d + (e - d) * tx[n] - top) * ty[n];
  };
  const right = part.x + part.width;
  const bottom = part.y + part.height;
  const from = (v: number) => Math.floor(v / BLOCK) * BLOCK;
  const who: number[] = [];
  for (let by = from(part.y); by < bottom; by += BLOCK) {
    const y0 = Math.max(part.y, by);
    const y1 = Math.min(bottom, by + BLOCK);
    for (let bx = from(part.x); bx < right; bx += BLOCK) {
      const x0 = Math.max(part.x, bx);
      const x1 = Math.min(right, bx + BLOCK);
      sums.fill(0);
      totals.fill(0);
      who.length = 0;
      for (let y = y0; y < y1; y++) {
        const gy = Math.max(0, Math.min(gh - 1, (box.y + y + 0.5) * g - 0.5));
        const row = Math.floor(gy);
        for (let x = x0; x < x1; x++) {
          const gx = Math.max(0, Math.min(gw - 1, (box.x + x + 0.5) * g - 0.5));
          const column = Math.floor(gx);
          const n = (y - by) * BLOCK + x - bx;
          cells[n] = (row - grid.y) * grid.width + column - grid.x;
          tx[n] = gx - column;
          ty[n] = gy - row;
          for (let j = cells[n] * NEAR; j < (cells[n] + 1) * NEAR; j++) {
            if (near[j] < 0) break;
            if (!who.includes(near[j])) who.push(near[j]);
          }
        }
      }
      /** Adds shot `k` to the block's pixels by `weightOf` each; those outside it get none. */
      const add = (k: number, weightOf: (n: number) => number) => {
        const shot = shots[k];
        const soft = broad?.soft[k];
        const gain = gains[k];
        const at = (x: number, y: number) =>
          maps[k](...toPanorama(layout, box.x + x, box.y + y));
        const corners = [
          at(bx, by),
          at(bx + BLOCK, by),
          at(bx, by + BLOCK),
          at(bx + BLOCK, by + BLOCK),
        ];
        const [a, b, c, d] = corners;
        for (let y = y0; y < y1; y++) {
          const v = (y - by) / BLOCK;
          for (let x = x0; x < x1; x++) {
            const n = (y - by) * BLOCK + x - bx;
            const weight = weightOf(n);
            if (weight <= 1e-4) continue;
            let sx: number;
            let sy: number;
            if (a && b && c && d) {
              const u = (x - bx) / BLOCK;
              const ax = a[0] + (b[0] - a[0]) * u;
              const ay = a[1] + (b[1] - a[1]) * u;
              sx = ax + (c[0] + (d[0] - c[0]) * u - ax) * v;
              sy = ay + (c[1] + (d[1] - c[1]) * u - ay) * v;
            } else {
              const place = at(x, y);
              if (!place) continue;
              [sx, sy] = place;
            }
            if (
              sx < -0.5 ||
              sy < -0.5 ||
              sx > shot.width - 0.5 ||
              sy > shot.height - 0.5
            )
              continue;
            colorAt(shot, sx, sy, color);
            const w = weight * gain;
            for (let ch = 0; ch < 3; ch++) {
              sums[n * 3 + ch] += soft
                ? (color[ch] - between(soft, 3, ch, n)) * w
                : color[ch] * w;
            }
            totals[n] += weight;
          }
        }
      };
      for (const k of who) add(k, (n) => between(masks[k], 1, 0, n));
      // Between the last cell a shot has and its edge: whichever is there.
      const isBare = () => {
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            if (totals[(y - by) * BLOCK + x - bx] === 0) return true;
          }
        }
        return false;
      };
      for (let k = 0; k < shots.length && isBare(); k++) {
        const bare = totals.map((total) => (total === 0 ? 1 : 0));
        add(k, (n) => bare[n]);
      }
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const n = (y - by) * BLOCK + x - bx;
          if (totals[n] === 0) continue;
          const to = ((y - part.y) * part.width + (x - part.x)) * 4;
          for (let c = 0; c < 3; c++) {
            out[to + c] =
              sums[n * 3 + c] / totals[n] +
              (broad ? between(broad.base, 3, c, n) : 0);
          }
          out[to + 3] = 255;
        }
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
  const colors = shots.map(() => new Float32Array(layout.gw * layout.gh * 3));
  gridRows(layout, shots, reach, colors, 0, layout.gh);
  const seams = stitchSeams(layout, plan, reach, colors, { blend, crop });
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
