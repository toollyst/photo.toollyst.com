import type { Stroke } from '../core/types';
import type { Pixels } from '../retouch/pixels';
import { pinnedPoint } from './puppet';

/*
 * Photoshop's Adaptive Wide Angle: a wide or fisheye lens's picture made
 * as a straight lens would have taken it, and the lines a person traces
 * along what should be straight (a horizon, a wall's edge) made straight,
 * level or upright. The lens is undone first (equidistant fisheye to
 * rectilinear, by the 35 mm focal length); the traced lines then pin the
 * picture where they should be and it bends to them as little as it can
 * (the puppet warp's moving least squares). Pure: a map from each pixel of
 * the result to where it reads the picture, the same at any size.
 */

export type WideAngleCorrection = 'fisheye' | 'perspective' | 'spherical';

export type WideAngleSettings = {
  correction: WideAngleCorrection;
  /** The lens's focal length, 35 mm equivalent (mm). */
  focal: number;
  /** How big the result is drawn, % (100 keeps the short sides' middles). */
  scale: number;
  /** Traced lines to make straight, any way they run (0–1 points). */
  lines: readonly Stroke[];
  /** Traced lines to make level. */
  horizontals: readonly Stroke[];
  /** Traced lines to make upright. */
  verticals: readonly Stroke[];
};

/** Half the diagonal of a 36 × 24 mm frame. */
const HALF_DIAGONAL_MM = Math.hypot(18, 12);
/** How close to a right angle off the axis a fisheye's rays are still drawn. */
const WIDEST = (Math.PI / 2) * 0.97;
/** Traced lines are pinned every this share of the picture's diagonal. */
const PIN_STEP = 0.02;
/** The bend's grid, its longer side in cells. */
const GRID_SIDE = 256;

type Point = [number, number];

/**
 * The lens's numbers: its middle (pixels), how big the result is drawn
 * and, for a fisheye, its focal length in pixels (`f`) and the scale its
 * straightened rays are drawn at (`k`): a pixel `r` from the middle of
 * the result reads `f atan(r / k / f)` from the middle of the picture.
 */
export type WideAngleLens = {
  cx: number;
  cy: number;
  scale: number;
  fisheye: { f: number; k: number } | null;
};

export function wideAngleLens(
  settings: WideAngleSettings,
  width: number,
  height: number,
): WideAngleLens {
  const cx = width / 2;
  const cy = height / 2;
  const scale = Math.max(0.05, settings.scale / 100);
  if (settings.correction !== 'fisheye') {
    return { cx, cy, scale, fisheye: null };
  }
  const radius = Math.hypot(cx, cy);
  const f = (Math.max(1, settings.focal) / HALF_DIAGONAL_MM) * radius;
  // At 100% the middle of each short side stays where it was.
  const reference = Math.min(Math.min(cx, cy), f * WIDEST * 0.9);
  const k = (reference / (f * Math.tan(reference / f))) * scale;
  return { cx, cy, scale, fisheye: { f, k } };
}

/** The lens: from the picture to the straight lens's result and back, in pixels. */
function lensOf(settings: WideAngleSettings, width: number, height: number) {
  const { cx, cy, scale, fisheye } = wideAngleLens(settings, width, height);
  if (!fisheye) {
    return {
      forward: ([x, y]: Point): Point | null => [
        cx + (x - cx) * scale,
        cy + (y - cy) * scale,
      ],
      back: ([x, y]: Point): Point | null => [
        cx + (x - cx) / scale,
        cy + (y - cy) / scale,
      ],
    };
  }
  const { f, k } = fisheye;
  return {
    forward: ([x, y]: Point): Point | null => {
      const r = Math.hypot(x - cx, y - cy);
      if (r < 1e-9) return [x, y];
      const angle = r / f;
      if (angle >= WIDEST) return null;
      const s = (f * Math.tan(angle) * k) / r;
      return [cx + (x - cx) * s, cy + (y - cy) * s];
    },
    back: ([x, y]: Point): Point | null => {
      const r = Math.hypot(x - cx, y - cy);
      if (r < 1e-9) return [x, y];
      const s = (f * Math.atan(r / k / f)) / r;
      return [cx + (x - cx) * s, cy + (y - cy) * s];
    },
  };
}

/** A traced line's points in pixels, one every PIN_STEP of the diagonal along it. */
function densePoints(stroke: Stroke, width: number, height: number): Point[] {
  const points: Point[] = [];
  for (let i = 0; i + 1 < stroke.points.length; i += 2) {
    points.push([stroke.points[i] * width, stroke.points[i + 1] * height]);
  }
  const step = PIN_STEP * Math.hypot(width, height);
  const out: Point[] = points.slice(0, 1);
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const parts = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 1; j <= parts; j++) {
      out.push([ax + ((bx - ax) * j) / parts, ay + ((by - ay) * j) / parts]);
    }
  }
  return out;
}

/** How many parts a line traced by its ends alone is kept in. */
const TRACED_PARTS = 16;

/**
 * The points (0–1 of the picture) along what runs straight in the scene
 * from one place of the picture to another, as its lens bent it: what a
 * line traced by its two ends is kept as. The straight line between them
 * where no lens bends it, or one end is past what the lens is undone to.
 */
export function tracedLine(
  settings: WideAngleSettings,
  { width, height }: { width: number; height: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number[] {
  const from: Point = [a.x * width, a.y * height];
  const to: Point = [b.x * width, b.y * height];
  const parts = Array.from(
    { length: TRACED_PARTS + 1 },
    (_, k) => k / TRACED_PARTS,
  );
  const mixed = (p: Point, q: Point, t: number): Point => [
    p[0] + (q[0] - p[0]) * t,
    p[1] + (q[1] - p[1]) * t,
  ];
  const along = (): Point[] => {
    if (settings.correction === 'spherical') {
      const [p, q] = [from, to].map(([x, y]) => onSphere(x, y, width, height));
      return parts.map((t) => {
        const at = p.map((v, k) => v + (q[k] - v) * t);
        const length = Math.hypot(...at) || 1;
        return offSphere(at.map((v) => v / length) as Vector, width, height);
      });
    }
    const { forward, back } = lensOf(settings, width, height);
    const [p, q] = [forward(from), forward(to)];
    const bent =
      p && q
        ? parts.map((t) => back(mixed(p, q, t)))
        : ([] as (Point | null)[]);
    return bent.length && bent.every((each): each is Point => !!each)
      ? bent
      : parts.map((t) => mixed(from, to, t));
  };
  return along().flatMap(([x, y]) => [x / width, y / height]);
}

/** Where traced points go: onto the line that fits them, level or upright. */
function straightened(points: Point[], way: 'any' | 'level' | 'upright') {
  const n = points.length;
  let mx = 0;
  let my = 0;
  for (const [x, y] of points) {
    mx += x / n;
    my += y / n;
  }
  if (way === 'level') return points.map(([x]): Point => [x, my]);
  if (way === 'upright') return points.map(([, y]): Point => [mx, y]);
  // The line through their middle along which they spread most.
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const [x, y] of points) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
  }
  const angle = Math.atan2(2 * sxy, sxx - syy) / 2;
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  return points.map(([x, y]): Point => {
    const t = (x - mx) * ux + (y - my) * uy;
    return [mx + t * ux, my + t * uy];
  });
}

/** The pins the traced lines make: where each point is now, and where it should be. */
function pinsOf(
  settings: WideAngleSettings,
  width: number,
  height: number,
  forward: (p: Point) => Point | null,
) {
  const at: Point[] = [];
  const to: Point[] = [];
  const ways = [
    [settings.lines, 'any'],
    [settings.horizontals, 'level'],
    [settings.verticals, 'upright'],
  ] as const;
  for (const [strokes, way] of ways) {
    for (const stroke of strokes) {
      const points = densePoints(stroke, width, height)
        .map(forward)
        .filter((p): p is Point => p !== null);
      if (points.length < 2) continue;
      const straight = straightened(points, way);
      at.push(...points);
      to.push(...straight);
    }
  }
  const moved = at.some(
    ([x, y], i) => Math.abs(x - to[i][0]) + Math.abs(y - to[i][1]) > 1e-6,
  );
  return moved ? { at, to } : null;
}

type Vector = [number, number, number];

/** An equirectangular picture's point (pixels) on the sphere: y up, z ahead at its middle. */
function onSphere(x: number, y: number, width: number, height: number): Vector {
  const longitude = (x / width) * 2 * Math.PI - Math.PI;
  const latitude = Math.PI / 2 - (y / height) * Math.PI;
  return [
    Math.cos(latitude) * Math.sin(longitude),
    Math.sin(latitude),
    Math.cos(latitude) * Math.cos(longitude),
  ];
}

/** A direction on the sphere back to the equirectangular picture, in pixels. */
function offSphere([x, y, z]: Vector, width: number, height: number): Point {
  const longitude = Math.atan2(x, z);
  const latitude = Math.asin(Math.max(-1, Math.min(1, y)));
  return [
    ((longitude + Math.PI) / (2 * Math.PI)) * width,
    ((Math.PI / 2 - latitude) / Math.PI) * height,
  ];
}

/** The unit eigenvector of a symmetric 3 × 3 matrix with the smallest eigenvalue (Jacobi). */
export function smallestEigenvector(matrix: number[][]): Vector {
  const a = matrix.map((row) => [...row]);
  const v = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  for (let sweep = 0; sweep < 50; sweep++) {
    const off = a[0][1] ** 2 + a[0][2] ** 2 + a[1][2] ** 2;
    if (off < 1e-24) break;
    for (const [p, q] of [
      [0, 1],
      [0, 2],
      [1, 2],
    ]) {
      if (Math.abs(a[p][q]) < 1e-30) continue;
      const theta = (a[q][q] - a[p][p]) / (2 * a[p][q]);
      const t =
        Math.sign(theta || 1) /
        (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1);
      const s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = a[k][p];
        const akq = a[k][q];
        a[k][p] = c * akp - s * akq;
        a[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = a[p][k];
        const aqk = a[q][k];
        a[p][k] = c * apk - s * aqk;
        a[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = v[k][p];
        const vkq = v[k][q];
        v[k][p] = c * vkp - s * vkq;
        v[k][q] = s * vkp + c * vkq;
      }
    }
  }
  let least = 0;
  for (let k = 1; k < 3; k++) if (a[k][k] < a[least][least]) least = k;
  return [v[0][least], v[1][least], v[2][least]];
}

/** The plane through the sphere's middle that a traced line's points lie nearest: its normal. */
function greatCircle(points: Vector[]): Vector {
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (const p of points) {
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) m[i][j] += p[i] * p[j];
  }
  return smallestEigenvector(m);
}

/**
 * Photoshop's Full Spherical: a 360° panorama (equirectangular, 2:1) turned
 * on the sphere so the traced uprights run straight up and down (their
 * great circles through the poles) and the traced level lines lie along the
 * horizon (the equator), the least turn that does it. The rotation, as a
 * matrix from the picture's directions to the result's.
 */
export function sphericalTurn(
  settings: WideAngleSettings,
  width: number,
  height: number,
): number[][] {
  const pole = (stroke: Stroke) => {
    const points: Vector[] = [];
    for (let i = 0; i + 1 < stroke.points.length; i += 2) {
      points.push(
        onSphere(
          stroke.points[i] * width,
          stroke.points[i + 1] * height,
          width,
          height,
        ),
      );
    }
    return points.length >= 2 ? greatCircle(densePath(points)) : null;
  };
  // Up is the direction an upright's circle's normal is square to and a
  // level line's lies along: the least of Σ (n·u)² over uprights less Σ
  // over level lines, pulled a little toward the picture's own up.
  const m = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const add = (n: Vector, weight: number) => {
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) m[i][j] += weight * n[i] * n[j];
    }
  };
  let count = 0;
  for (const [strokes, weight] of [
    [settings.verticals, 1],
    [settings.horizontals, -1],
  ] as const) {
    for (const stroke of strokes) {
      const n = pole(stroke);
      if (!n) continue;
      add(n, weight);
      count++;
    }
  }
  add([0, 1, 0], -1e-3 * Math.max(1, count));
  let up = smallestEigenvector(m);
  if (up[1] < 0) up = [-up[0], -up[1], -up[2]];
  // The turn taking `up` to the result's up, round the axis square to both.
  const axis: Vector = [-up[2], 0, up[0]];
  const sin = Math.hypot(axis[0], axis[2]);
  const cos = up[1];
  if (sin < 1e-12) {
    return [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ];
  }
  const [x, y, z] = axis.map((v) => v / sin);
  const t = 1 - cos;
  return [
    [t * x * x + cos, t * x * y - sin * z, t * x * z + sin * y],
    [t * x * y + sin * z, t * y * y + cos, t * y * z - sin * x],
    [t * x * z - sin * y, t * y * z + sin * x, t * z * z + cos],
  ];
}

/** Points along a traced path on the sphere, a few between each two, so a long stroke weighs as much as its length. */
function densePath(points: Vector[]): Vector[] {
  const out: Vector[] = points.slice(0, 1);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    for (let k = 1; k <= 8; k++) {
      const t = k / 8;
      const p: Vector = [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
      ];
      const length = Math.hypot(...p) || 1;
      out.push([p[0] / length, p[1] / length, p[2] / length]);
    }
  }
  return out;
}

/** The map of a turned 360° panorama: each result pixel reads the picture where its direction came from. */
function sphericalMap(
  settings: WideAngleSettings,
  width: number,
  height: number,
): Float32Array {
  const r = sphericalTurn(settings, width, height);
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [dx, dy, dz] = onSphere(x + 0.5, y + 0.5, width, height);
      // The inverse of a turn is its transpose.
      const source: Vector = [
        r[0][0] * dx + r[1][0] * dy + r[2][0] * dz,
        r[0][1] * dx + r[1][1] * dy + r[2][1] * dz,
        r[0][2] * dx + r[1][2] * dy + r[2][2] * dz,
      ];
      const [sx, sy] = offSphere(source, width, height);
      const o = (y * width + x) * 2;
      // Round the seam: read inside, not past, the picture's sides.
      out[o] = Math.min(width - 0.5, Math.max(0.5, sx));
      out[o + 1] = Math.min(height - 0.5, Math.max(0.5, sy));
    }
  }
  return out;
}

/** Whether the settings change nothing. */
export function isPlainWideAngle(settings: WideAngleSettings) {
  if (settings.correction === 'spherical') {
    return !settings.horizontals.length && !settings.verticals.length;
  }
  return (
    settings.correction !== 'fisheye' &&
    settings.scale === 100 &&
    !settings.lines.length &&
    !settings.horizontals.length &&
    !settings.verticals.length
  );
}

/**
 * The bend the traced lines make (not for Full Spherical): on a coarse
 * grid read between its cells, smooth away from the pins and the same
 * grid whatever the picture's size; for each grid point (`gw` × `gh`,
 * corners on the picture's corners) how far, x then y in pixels, the
 * result's point moves before the lens is undone. Null when nothing is
 * traced or nothing moves.
 */
export function wideAngleBend(
  settings: WideAngleSettings,
  width: number,
  height: number,
): { grid: Float32Array; gw: number; gh: number } | null {
  const { forward } = lensOf(settings, width, height);
  const pins = pinsOf(settings, width, height, forward);
  if (!pins) return null;
  const gw = Math.max(
    2,
    Math.round((GRID_SIDE * width) / Math.max(width, height)),
  );
  const gh = Math.max(
    2,
    Math.round((GRID_SIDE * height) / Math.max(width, height)),
  );
  const grid = new Float32Array(gw * gh * 2);
  for (let j = 0; j < gh; j++) {
    for (let i = 0; i < gw; i++) {
      const v: Point = [(i / (gw - 1)) * width, (j / (gh - 1)) * height];
      const [sx, sy] = pinnedPoint(v, pins.to, pins.at, 'rigid');
      grid[(j * gw + i) * 2] = sx - v[0];
      grid[(j * gw + i) * 2 + 1] = sy - v[1];
    }
  }
  return { grid, gw, gh };
}

/**
 * Where each pixel of a `width` × `height` result reads the picture, in
 * pixels (x, y pairs, row by row; NaN where it shows nothing).
 */
export function wideAngleMap(
  settings: WideAngleSettings,
  width: number,
  height: number,
): Float32Array {
  if (settings.correction === 'spherical') {
    return sphericalMap(settings, width, height);
  }
  const { back } = lensOf(settings, width, height);
  const bend = wideAngleBend(settings, width, height);
  const grid = bend?.grid;
  const gw = bend?.gw ?? 2;
  const gh = bend?.gh ?? 2;
  const out = new Float32Array(width * height * 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let px = x + 0.5;
      let py = y + 0.5;
      if (grid) {
        const gx = Math.min(gw - 1, Math.max(0, (px / width) * (gw - 1)));
        const gy = Math.min(gh - 1, Math.max(0, (py / height) * (gh - 1)));
        const i0 = Math.min(gw - 2, Math.floor(gx));
        const j0 = Math.min(gh - 2, Math.floor(gy));
        const u = gx - i0;
        const v = gy - j0;
        const at = (i: number, j: number, c: number) =>
          grid[(j * gw + i) * 2 + c];
        for (let c = 0; c < 2; c++) {
          const d =
            at(i0, j0, c) * (1 - u) * (1 - v) +
            at(i0 + 1, j0, c) * u * (1 - v) +
            at(i0, j0 + 1, c) * (1 - u) * v +
            at(i0 + 1, j0 + 1, c) * u * v;
          if (c === 0) px += d;
          else py += d;
        }
      }
      const source = back([px, py]);
      const o = (y * width + x) * 2;
      out[o] = source ? source[0] : Number.NaN;
      out[o + 1] = source ? source[1] : Number.NaN;
    }
  }
  return out;
}

/**
 * The picture read through a map (pixel x, y for each pixel of `out`),
 * bilinearly and weighed by alpha; clear past its edges. Bytes, or
 * floats (0–255) where nothing is to be rounded.
 */
export function remapPixels(
  source: Pixels | { data: Float32Array; width: number; height: number },
  map: Float32Array,
  out: Uint8ClampedArray | Float32Array,
) {
  const { data, width, height } = source;
  for (let i = 0, o = 0; o < out.length; i += 2, o += 4) {
    const x = map[i] - 0.5;
    const y = map[i + 1] - 0.5;
    if (!(x > -1 && y > -1 && x < width && y < height)) {
      out[o + 3] = 0;
      continue;
    }
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 0;
    for (let k = 0; k < 4; k++) {
      const sx = x0 + (k & 1);
      const sy = y0 + (k >> 1);
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue;
      const weight = (k & 1 ? fx : 1 - fx) * (k >> 1 ? fy : 1 - fy);
      const p = (sy * width + sx) * 4;
      const alpha = data[p + 3] * weight;
      r += data[p] * alpha;
      g += data[p + 1] * alpha;
      b += data[p + 2] * alpha;
      a += alpha;
    }
    out[o + 3] = a;
    if (a <= 0) continue;
    out[o] = r / a;
    out[o + 1] = g / a;
    out[o + 2] = b / a;
  }
}
