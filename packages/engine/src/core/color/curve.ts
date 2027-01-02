import { clamp } from '../place/geometry';
import type { Curve, CurveChannel } from '../types';

export const CURVE_CHANNELS: readonly CurveChannel[] = [
  'rgb',
  'red',
  'green',
  'blue',
];

/** A curve that changes nothing: black stays black, white stays white. */
export const LINEAR_POINTS: readonly number[] = [0, 0, 1, 1];

export const LINEAR_CURVE: Curve = {
  rgb: [...LINEAR_POINTS],
  red: [...LINEAR_POINTS],
  green: [...LINEAR_POINTS],
  blue: [...LINEAR_POINTS],
};

/** Points per channel: as many as a Photoshop file's curve holds. */
export const MAX_CURVE_POINTS = 19;
/** Two points closer than this along x, one 8-bit level, are one place; the later one goes. */
export const MIN_CURVE_GAP = 0.0039;

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** Valid points for one channel: in 0–1, sorted, spaced out, at least two. */
export function normalizeCurve(value: unknown): number[] {
  if (!Array.isArray(value)) return [...LINEAR_POINTS];
  const pairs: [number, number][] = [];
  for (let i = 0; i + 1 < value.length; i += 2) {
    const [x, y] = [value[i], value[i + 1]];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push([round4(clamp(x, 0, 1)), round4(clamp(y, 0, 1))]);
    }
  }
  pairs.sort((a, b) => a[0] - b[0]);
  const kept: [number, number][] = [];
  for (const pair of pairs) {
    const last = kept.at(-1);
    if (!last || pair[0] - last[0] >= MIN_CURVE_GAP - 1e-9) kept.push(pair);
  }
  if (kept.length < 2) return [...LINEAR_POINTS];
  return kept.slice(0, MAX_CURVE_POINTS).flat();
}

export const isLinearCurve = (points: readonly number[]) =>
  points.length === 4 &&
  points[0] === points[1] &&
  points[2] === points[3] &&
  points[0] === 0 &&
  points[2] === 1;

/**
 * How steep a smooth monotone cubic (Fritsch–Carlson) is at each point: it
 * never swings past the points the way a free spline does.
 */
function steadyTangents(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length;
  const slopes = xs
    .slice(0, -1)
    .map((x, i) => (ys[i + 1] - ys[i]) / (xs[i + 1] - x || 1));
  const tangents = xs.map((_, i) => {
    if (i === 0) return slopes[0];
    if (i === n - 1) return slopes[n - 2];
    const [before, after] = [slopes[i - 1], slopes[i]];
    return before * after <= 0 ? 0 : (before + after) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    const slope = slopes[i];
    if (slope === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      continue;
    }
    const a = tangents[i] / slope;
    const b = tangents[i + 1] / slope;
    const length = a * a + b * b;
    if (length > 9) {
      const t = 3 / Math.sqrt(length);
      tangents[i] = t * a * slope;
      tangents[i + 1] = t * b * slope;
    }
  }
  return tangents;
}

/**
 * How steep the natural cubic spline is at each point: the curve of a bent
 * ruler, its bend the same on both sides of every point and none at the
 * ends. It may swing past the points, as Photoshop's Curves does.
 */
function freeTangents(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length;
  // Each row: below, on and above the diagonal, and what it comes to
  // (Thomas' way for a tridiagonal matrix, above and right made as it goes).
  const above = new Array<number>(n).fill(0);
  const right = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const before = i > 0 ? 1 / (xs[i] - xs[i - 1]) : 0;
    const after = i < n - 1 ? 1 / (xs[i + 1] - xs[i]) : 0;
    let sum = 0;
    if (i > 0) sum += 3 * (ys[i] - ys[i - 1]) * before * before;
    if (i < n - 1) sum += 3 * (ys[i + 1] - ys[i]) * after * after;
    const on = 2 * (before + after) - before * (i > 0 ? above[i - 1] : 0);
    above[i] = after / on;
    right[i] = (sum - before * (i > 0 ? right[i - 1] : 0)) / on;
  }
  const tangents = right;
  for (let i = n - 2; i >= 0; i--) tangents[i] -= above[i] * tangents[i + 1];
  return tangents;
}

/**
 * The curve through the points as a function of 0–1 input: a smooth one
 * that never swings past them, or the free one Photoshop draws (`free`);
 * outside the points it stays level.
 */
export function curveFunction(
  points: readonly number[],
  free = false,
): (x: number) => number {
  const n = points.length / 2;
  const xs = Array.from({ length: n }, (_, i) => points[i * 2]);
  const ys = Array.from({ length: n }, (_, i) => points[i * 2 + 1]);
  const tangents = free ? freeTangents(xs, ys) : steadyTangents(xs, ys);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const y =
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * tangents[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * tangents[i + 1];
    return clamp(y, 0, 1);
  };
}

/** The curve as a lookup table from 0–255 to 0–255. */
export function curveTable(
  points: readonly number[],
  free = false,
): Uint8ClampedArray {
  const at = curveFunction(points, free);
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) table[v] = Math.round(at(v / 255) * 255);
  return table;
}

/**
 * Lightroom's parametric tone curve: four sliders (−100–100) that lift or
 * lower the shadows, darks, lights and highlights, the four regions split
 * at three places (0–100). Each slider moves its region most and fades
 * into the ones beside; the black and white ends stay, and the curve never
 * turns back on itself.
 */
export type ParametricCurve = {
  shadows: number;
  darks: number;
  lights: number;
  highlights: number;
  /** Where shadows give way to darks, darks to lights, lights to highlights (0–100, rising). */
  splits: readonly [number, number, number];
};

/**
 * The parametric curve at `count` even steps over 0–1, unrounded. Each
 * sample is held at least as high as the one before, so the curve never
 * turns back.
 */
export function parametricSamples(
  curve: ParametricCurve,
  count: number,
): Float64Array {
  const [a, b, c] = [...curve.splits]
    .map((s) => clamp(s / 100, 0.05, 0.95))
    .sort((x, y) => x - y);
  const regions: [number, number, number][] = [
    [0, a, curve.shadows],
    [a, b, curve.darks],
    [b, c, curve.lights],
    [c, 1, curve.highlights],
  ];
  const samples = new Float64Array(count);
  let last = 0;
  for (let i = 0; i < count; i++) {
    const x = i / (count - 1);
    let shift = 0;
    for (const [from, to, amount] of regions) {
      if (!amount) continue;
      // A raised-cosine bump over the region, reaching half a region past
      // each side so neighbours blend.
      const middle = (from + to) / 2;
      const reach = to - from;
      const d = Math.abs(x - middle) / reach;
      if (d >= 1) continue;
      shift += (amount / 100) * 0.25 * Math.cos((d * Math.PI) / 2) ** 2;
    }
    // Ends stay: the shift fades to nothing at black and white.
    const y = clamp(x + shift * Math.sqrt(Math.sin(Math.PI * x)), 0, 1);
    last = Math.max(last, y);
    samples[i] = last;
  }
  return samples;
}

/** The parametric curve as a lookup table from 0–255 to 0–255. */
export function parametricTable(curve: ParametricCurve): Uint8ClampedArray {
  return Uint8ClampedArray.from(parametricSamples(curve, 256), (y) =>
    Math.round(y * 255),
  );
}

/** Whether the parametric curve's sliders are all at 0. */
export const isFlatParametric = (curve: ParametricCurve) =>
  !curve.shadows && !curve.darks && !curve.lights && !curve.highlights;
