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

export type WideAngleCorrection = 'fisheye' | 'perspective';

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

/** The lens: from the picture to the straight lens's result and back, in pixels. */
function lensOf(settings: WideAngleSettings, width: number, height: number) {
  const cx = width / 2;
  const cy = height / 2;
  const scale = Math.max(0.05, settings.scale / 100);
  const radius = Math.hypot(cx, cy);
  if (settings.correction !== 'fisheye') {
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
  const f = (Math.max(1, settings.focal) / HALF_DIAGONAL_MM) * radius;
  // At 100% the middle of each short side stays where it was.
  const reference = Math.min(Math.min(cx, cy), f * WIDEST * 0.9);
  const k = (reference / (f * Math.tan(reference / f))) * scale;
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

/** Whether the settings change nothing. */
export function isPlainWideAngle(settings: WideAngleSettings) {
  return (
    settings.correction !== 'fisheye' &&
    settings.scale === 100 &&
    !settings.lines.length &&
    !settings.horizontals.length &&
    !settings.verticals.length
  );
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
  const { forward, back } = lensOf(settings, width, height);
  const pins = pinsOf(settings, width, height, forward);
  // The bend, on a coarse grid read between its cells: smooth away from
  // the pins, and the same grid whatever the picture's size.
  let grid: Float32Array | null = null;
  const gw = Math.max(
    2,
    Math.round((GRID_SIDE * width) / Math.max(width, height)),
  );
  const gh = Math.max(
    2,
    Math.round((GRID_SIDE * height) / Math.max(width, height)),
  );
  if (pins) {
    grid = new Float32Array(gw * gh * 2);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < gw; i++) {
        const v: Point = [(i / (gw - 1)) * width, (j / (gh - 1)) * height];
        const [sx, sy] = pinnedPoint(v, pins.to, pins.at, 'rigid');
        grid[(j * gw + i) * 2] = sx - v[0];
        grid[(j * gw + i) * 2 + 1] = sy - v[1];
      }
    }
  }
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
 * bilinearly and weighed by alpha; clear past its edges.
 */
export function remapPixels(
  source: Pixels,
  map: Float32Array,
  out: Uint8ClampedArray,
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
