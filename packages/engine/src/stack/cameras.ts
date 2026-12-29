import type { Match } from './features';
import { type Homography, invertH, multiplyH, solve } from './homography';

/*
 * How a camera that turned on the spot stood for each shot of a panorama:
 * which way it looked (a rotation) and its focal length, worked out from
 * the points the shots share. Each pair's homography gives how the camera
 * turned between two shots; joined by the best-matched pairs they are a
 * start, and then all of them are moved together until the shared points
 * look the same way from every shot (Brown and Lowe's bundle adjustment,
 * the angle between rays as the error, wrong matches weighed down), with
 * how far the lens they share bends lines, so nothing adds up along a long
 * sweep. Last, the whole is stood upright:
 * a level sweep's cameras have their sides in one plane, whose normal is
 * up. Pure.
 */

/** 3 × 3, row by row: a direction in the scene to one in the camera (x right, y down, z ahead). */
export type Rotation = number[];

export type Camera = {
  /** Pixels. */
  focal: number;
  r: Rotation;
  /** How its lens bends lines: a pixel `d` focal lengths from the middle is seen `1 + bend × d²` times further. */
  bend: number;
  /** Where its lens looks: focal lengths right and down of the picture's middle (a lens never sits exactly there, a cropped shot far from it). */
  aside: [number, number];
};

/** What of a camera says which pixel sees which ray. */
type Lens = Pick<Camera, 'focal' | 'bend' | 'aside'>;

type Size = { width: number; height: number };

/** Two shots' shared points: `i`'s to `j`'s, the homography they agree on, and them. */
export type Shared = {
  i: number;
  j: number;
  h: Homography;
  inliers: Match[];
};

type Vector = [number, number, number];

const transpose = (m: Rotation): Rotation => [
  m[0],
  m[3],
  m[6],
  m[1],
  m[4],
  m[7],
  m[2],
  m[5],
  m[8],
];

export const turned = (m: Rotation, [x, y, z]: Vector): Vector => [
  m[0] * x + m[1] * y + m[2] * z,
  m[3] * x + m[4] * y + m[5] * z,
  m[6] * x + m[7] * y + m[8] * z,
];

const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

const unit = (v: Vector): Vector => {
  const long = Math.hypot(...v) || 1;
  return [v[0] / long, v[1] / long, v[2] / long];
};

/** The rotation about `v` by its length in radians (Rodrigues). */
export function rotationOf(v: Vector): Rotation {
  const angle = Math.hypot(...v);
  if (angle < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const [x, y, z] = [v[0] / angle, v[1] / angle, v[2] / angle];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * x * y + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * x * z - s * y,
    t * y * z + s * x,
    t * z * z + c,
  ];
}

/** The rotation nearest `m` (its rows made square to each other, evenly: Newton's polar iteration). */
function nearestRotation(m: Rotation): Rotation | null {
  let now = m;
  for (let round = 0; round < 30; round++) {
    const back = invertH(now);
    if (!back) return null;
    const other = transpose(back);
    let moved = 0;
    const next = now.map((v, k) => {
      const value = (v + other[k]) / 2;
      moved += Math.abs(value - v);
      return value;
    });
    now = next;
    if (moved < 1e-12) break;
  }
  const up = cross([now[0], now[1], now[2]], [now[3], now[4], now[5]]);
  return dot(up, [now[6], now[7], now[8]]) > 0 ? now : null;
}

/** The ray of a shot's pixel in its camera. */
export function rayOf(
  x: number,
  y: number,
  size: Size,
  { focal, bend, aside }: Lens,
): Vector {
  const a = x - size.width / 2 - aside[0] * focal;
  const b = y - size.height / 2 - aside[1] * focal;
  const further = 1 + (bend * (a * a + b * b)) / (focal * focal);
  return unit([a * further, b * further, focal]);
}

/** The pixel a ray ahead of its camera is on, `a` and `b` its slopes from straight ahead: `rayOf` back again. */
export function pixelOf(
  a: number,
  b: number,
  size: Size,
  { focal, bend, aside }: Lens,
): [number, number] {
  let by = 1;
  if (bend) {
    // How far it is from the middle solves d + bend × d³ = seen.
    const seen = Math.hypot(a, b);
    let d = seen;
    for (let k = 0; k < 6; k++) {
      const slope = 1 + 3 * bend * d * d;
      // Past where the lens turns back on itself, there is no such pixel.
      if (slope <= 0.05) return [Number.NaN, Number.NaN];
      d -= (d + bend * d * d * d - seen) / slope;
    }
    by = seen > 0 ? d / seen : 1;
  }
  return [
    (a * by + aside[0]) * focal + size.width / 2,
    (b * by + aside[1]) * focal + size.height / 2,
  ];
}

/** How camera j is turned from camera i by the homography of their pixels, both `focal`. */
function turnOf(h: Homography, a: Size, b: Size, focal: number) {
  const from: Homography = [
    focal,
    0,
    a.width / 2,
    0,
    focal,
    a.height / 2,
    0,
    0,
    1,
  ];
  const to: Homography = [
    1 / focal,
    0,
    -b.width / 2 / focal,
    0,
    1 / focal,
    -b.height / 2 / focal,
    0,
    0,
    1,
  ];
  const m = multiplyH(to, multiplyH(h, from));
  const [a0, b0, c0, d0, e0, f0, g0, h0, i0] = m;
  const det =
    a0 * (e0 * i0 - f0 * h0) -
    b0 * (d0 * i0 - f0 * g0) +
    c0 * (d0 * h0 - e0 * g0);
  if (Math.abs(det) < 1e-12) return null;
  const scale = Math.cbrt(det);
  return nearestRotation(m.map((v) => v / scale));
}

/** Every camera it can reach from shot 0 by the best-matched pairs. */
function chained(
  count: number,
  shared: Shared[],
  sizes: Size[],
  focal: number,
): (Camera | null)[] {
  const out: (Camera | null)[] = new Array(count).fill(null);
  out[0] = { focal, r: [1, 0, 0, 0, 1, 0, 0, 0, 1], bend: 0, aside: [0, 0] };
  const pairs = [...shared].sort((a, b) => b.inliers.length - a.inliers.length);
  for (;;) {
    const next = pairs.find(({ i, j }) => !!out[i] !== !!out[j]);
    if (!next) return out;
    pairs.splice(pairs.indexOf(next), 1);
    const turn = turnOf(next.h, sizes[next.i], sizes[next.j], focal);
    if (!turn) continue;
    const from = out[next.i];
    const to = out[next.j];
    if (from)
      out[next.j] = {
        focal,
        r: multiplyH(turn, from.r),
        bend: 0,
        aside: [0, 0],
      };
    else if (to) {
      out[next.i] = {
        focal,
        r: multiplyH(transpose(turn), to.r),
        bend: 0,
        aside: [0, 0],
      };
    }
  }
}

/** The most points of one pair the cameras are moved by: more say nothing new. */
const MOST = 150;
/** Rays apart by more than this, in pixels, count less and less (Huber). */
const HUBER = 2;

type Point = { i: number; j: number; a: [number, number]; b: [number, number] };

/** How far apart each point's two rays are, in pixels: three numbers a point. */
function errors(points: Point[], cameras: Camera[], sizes: Size[]) {
  const out = new Float64Array(points.length * 3);
  points.forEach(({ i, j, a, b }, k) => {
    const ci = cameras[i];
    const cj = cameras[j];
    const [ax, ay, az] = turned(
      transpose(ci.r),
      rayOf(a[0], a[1], sizes[i], ci),
    );
    const [bx, by, bz] = turned(
      transpose(cj.r),
      rayOf(b[0], b[1], sizes[j], cj),
    );
    const f = Math.sqrt(ci.focal * cj.focal);
    out[k * 3] = (ax - bx) * f;
    out[k * 3 + 1] = (ay - by) * f;
    out[k * 3 + 2] = (az - bz) * f;
  });
  return out;
}

const weightOf = (e: Float64Array, k: number) => {
  const off = Math.hypot(e[k * 3], e[k * 3 + 1], e[k * 3 + 2]);
  return off <= HUBER ? 1 : HUBER / off;
};

const costOf = (e: Float64Array) => {
  let sum = 0;
  for (let k = 0; k < e.length / 3; k++) {
    const off = Math.hypot(e[k * 3], e[k * 3 + 1], e[k * 3 + 2]);
    sum += off <= HUBER ? off * off : HUBER * (2 * off - HUBER);
  }
  return sum;
};

/** `camera` moved: turned by three small angles and its focal length grown by a share. */
const nudged = (
  camera: Camera,
  by: ArrayLike<number>,
  at: number,
  lens: readonly number[],
): Camera => ({
  r: multiplyH(rotationOf([by[at], by[at + 1], by[at + 2]]), camera.r),
  focal: camera.focal * Math.exp(by[at + 3]),
  bend: camera.bend + lens[0],
  aside: [camera.aside[0] + lens[1], camera.aside[1] + lens[2]],
});

/** What is known of each camera: three angles and its focal length. */
const KNOWNS = 4;
/** How strongly the focal lengths are held to one another, a pixel's worth a share. */
const SAME_LENS = 60;
/** How strongly a lens is held to bending nothing: only what many points say moves it. */
const STRAIGHT = 400;
/** How strongly a lens is held to the picture's middle. */
const MIDDLE = 200;
/** What the lens all shots share is held to, by what is known of it: its bend, how far aside it looks. */
const HELD = [STRAIGHT, MIDDLE, MIDDLE];
const UNMOVED = [0, 0, 0];
const lensOf = ({ bend, aside }: Camera) => [bend, ...aside];

/** Moves every camera together until the shared points' rays agree (Levenberg–Marquardt). */
function together(
  start: Camera[],
  points: Point[],
  sizes: Size[],
): { cameras: Camera[]; error: number } {
  let cameras = start;
  // Each camera's own, and last the lens they share.
  const own = cameras.length * KNOWNS;
  const n = own + HELD.length;
  let e = errors(points, cameras, sizes);
  const apart = (all: Camera[]) => {
    const mean =
      all.reduce((sum, { focal }) => sum + Math.log(focal), 0) / all.length;
    return all.map(({ focal }) => SAME_LENS * (Math.log(focal) - mean));
  };
  const costWith = (all: Camera[], found: Float64Array) =>
    costOf(found) +
    apart(all).reduce((sum, v) => sum + v * v, 0) +
    lensOf(all[0]).reduce((sum, v, k) => sum + (HELD[k] * v) ** 2, 0);
  let cost = costWith(cameras, e);
  let damp = 1e-3;
  for (let round = 0; round < 60; round++) {
    const h = Array.from({ length: n }, () => new Array(n).fill(0));
    const g = new Array(n).fill(0);
    const small = 1e-6;
    // Each point is seen by two cameras: its slopes by their knowns.
    points.forEach((point, k) => {
      const weight = weightOf(e, k);
      const columns: { at: number; slope: Vector }[] = [];
      const two = { [point.i]: cameras[point.i], [point.j]: cameras[point.j] };
      const column = (at: number, moved: Record<number, Camera>) => {
        const all = { ...two, ...moved } as unknown as Camera[];
        const now = errors([point], all, sizes);
        columns.push({
          at,
          slope: [
            (now[0] - e[k * 3]) / small,
            (now[1] - e[k * 3 + 1]) / small,
            (now[2] - e[k * 3 + 2]) / small,
          ],
        });
      };
      for (const which of [point.i, point.j]) {
        for (let v = 0; v < KNOWNS; v++) {
          const by = [0, 0, 0, 0];
          by[v] = small;
          column(which * KNOWNS + v, {
            [which]: nudged(cameras[which], by, 0, UNMOVED),
          });
        }
      }
      for (let v = 0; v < HELD.length; v++) {
        const by = HELD.map((_, k) => (k === v ? small : 0));
        column(own + v, {
          [point.i]: nudged(cameras[point.i], [0, 0, 0, 0], 0, by),
          [point.j]: nudged(cameras[point.j], [0, 0, 0, 0], 0, by),
        });
      }
      for (const { at, slope } of columns) {
        g[at] -=
          weight *
          (slope[0] * e[k * 3] +
            slope[1] * e[k * 3 + 1] +
            slope[2] * e[k * 3 + 2]);
        for (const other of columns) {
          h[at][other.at] += weight * dot(slope, other.slope);
        }
      }
    });
    apart(cameras).forEach((off, k) => {
      const at = k * KNOWNS + 3;
      h[at][at] += SAME_LENS * SAME_LENS;
      g[at] -= SAME_LENS * off;
    });
    lensOf(cameras[0]).forEach((v, k) => {
      h[own + k][own + k] += HELD[k] * HELD[k];
      g[own + k] -= HELD[k] * HELD[k] * v;
    });
    // The first camera stays: the rest are as they stand to it.
    for (let v = 0; v < 3; v++) h[v][v] += 1e12;
    let better = false;
    for (let attempt = 0; attempt < 8; attempt++) {
      const m = h.map((row, r) =>
        row.map((v, c) => (r === c ? v * (1 + damp) + 1e-9 : v)),
      );
      const by = solve(m, g);
      if (by) {
        const next = cameras.map((camera, k) =>
          nudged(camera, by, k * KNOWNS, by.slice(own)),
        );
        const found = errors(points, next, sizes);
        const now = costWith(next, found);
        if (now < cost) {
          const gain = (cost - now) / cost;
          cameras = next;
          e = found;
          cost = now;
          damp = Math.max(1e-9, damp / 5);
          better = gain > 1e-7;
          break;
        }
      }
      damp *= 8;
    }
    if (!better) break;
  }
  let sum = 0;
  for (let k = 0; k < points.length; k++) {
    sum += Math.hypot(e[k * 3], e[k * 3 + 1], e[k * 3 + 2]);
  }
  return { cameras, error: sum / Math.max(1, points.length) };
}

/** The directions `v` along which a symmetric 3 × 3 matrix only stretches, most first (Jacobi). */
function axesOf(matrix: number[]): { size: number; v: Vector }[] {
  const a = [...matrix];
  let v: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  for (let round = 0; round < 50; round++) {
    let p = 0;
    let q = 1;
    for (const [r, c] of [
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[r * 3 + c]) > Math.abs(a[p * 3 + q])) [p, q] = [r, c];
    }
    const off = a[p * 3 + q];
    if (Math.abs(off) < 1e-14) break;
    const angle = Math.atan2(2 * off, a[q * 3 + q] - a[p * 3 + p]) / 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const g: number[] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    g[p * 3 + p] = c;
    g[q * 3 + q] = c;
    g[p * 3 + q] = s;
    g[q * 3 + p] = -s;
    const next = multiplyH(transpose(g), multiplyH(a, g));
    for (let k = 0; k < 9; k++) a[k] = next[k];
    v = multiplyH(v, g);
  }
  return [0, 1, 2]
    .map((k) => ({
      size: a[k * 3 + k],
      v: [v[k], v[3 + k], v[6 + k]] as Vector,
    }))
    .sort((x, y) => y.size - x.size);
}

/** Sweeps whose cameras' sides turn less than this say nothing of up (about 6° in all). */
const TURNED = 0.003;

/**
 * The scene turned so that the sweep is level and its middle straight
 * ahead: up is square to every camera's side (nobody tilts a camera one
 * way all along a sweep), or for shots hardly turned, the mean camera's
 * own up.
 */
export function upright(cameras: Camera[]): Camera[] {
  const sides = cameras.map(({ r }): Vector => [r[0], r[1], r[2]]);
  const downs = cameras.map(({ r }): Vector => [r[3], r[4], r[5]]);
  const aheads = cameras.map(({ r }): Vector => [r[6], r[7], r[8]]);
  const sum = (all: Vector[]): Vector =>
    all.reduce(
      (total, v) => [total[0] + v[0], total[1] + v[1], total[2] + v[2]],
      [0, 0, 0] as Vector,
    );
  const mean = unit(sum(downs));
  const spread = new Array(9).fill(0);
  for (const s of sides) {
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) spread[r * 3 + c] += s[r] * s[c];
    }
  }
  const axes = axesOf(spread.map((v) => v / cameras.length));
  let down = axes[1].size > TURNED ? axes[2].v : mean;
  if (dot(down, mean) < 0) down = [-down[0], -down[1], -down[2]];
  // Ahead: the middle of where the cameras look, made level.
  const flat = aheads.map((v): Vector => {
    const d = dot(v, down);
    return unit([v[0] - d * down[0], v[1] - d * down[1], v[2] - d * down[2]]);
  });
  const middle = midway(flat, down);
  const side = unit(cross(down, middle));
  const frame: Rotation = [...side, ...down, ...cross(side, down)];
  return cameras.map((camera) => ({
    ...camera,
    r: multiplyH(camera.r, transpose(frame)),
  }));
}

/** The direction opposite the widest gap between level directions: the middle of what they cover. */
function midway(flat: Vector[], down: Vector): Vector {
  const first = flat[0];
  const beside = cross(down, first);
  const angles = flat
    .map((v) => Math.atan2(dot(v, beside), dot(v, first)))
    .sort((a, b) => a - b);
  let widest = angles[0] + 2 * Math.PI - angles[angles.length - 1];
  let from = angles[angles.length - 1];
  for (let k = 1; k < angles.length; k++) {
    const gap = angles[k] - angles[k - 1];
    if (gap > widest) {
      widest = gap;
      from = angles[k - 1];
    }
  }
  const angle = from + widest / 2 + Math.PI;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return unit([
    c * first[0] + s * beside[0],
    c * first[1] + s * beside[1],
    c * first[2] + s * beside[2],
  ]);
}

/**
 * The cameras of `count` shots `sizes` large from what pairs of them
 * share, upright; null for a shot no pair joins to the first. `focal`: a
 * first guess, in pixels. `error`: how far the shared points' rays end up
 * apart on average, in pixels: a camera that turned on the spot leaves
 * well under one, one that moved leaves more.
 */
export function camerasOf(
  count: number,
  shared: Shared[],
  sizes: Size[],
  focal: number,
): { cameras: (Camera | null)[]; error: number } {
  const start = chained(count, shared, sizes, focal);
  const here = start.flatMap((camera, k) => (camera ? [k] : []));
  if (here.length < 2) return { cameras: start, error: 0 };
  const at = new Map(here.map((k, index) => [k, index]));
  const points: Point[] = shared.flatMap(({ i, j, inliers }) => {
    const a = at.get(i);
    const b = at.get(j);
    if (a === undefined || b === undefined) return [];
    const step = Math.max(1, inliers.length / MOST);
    return Array.from({ length: Math.min(MOST, inliers.length) }, (_, k) => {
      const m = inliers[Math.floor(k * step)];
      return {
        i: a,
        j: b,
        a: [m.ax, m.ay],
        b: [m.bx, m.by],
      } satisfies Point;
    });
  });
  const found = together(
    here.map((k) => start[k] as Camera),
    points,
    here.map((k) => sizes[k]),
  );
  const stood = upright(found.cameras);
  const cameras: (Camera | null)[] = new Array(count).fill(null);
  here.forEach((k, index) => {
    cameras[k] = stood[index];
  });
  return { cameras, error: found.error };
}
