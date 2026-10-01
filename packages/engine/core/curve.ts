import { clamp } from './geometry';
import type { Curve, CurveChannel } from './types';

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

/** Points per channel: plenty for any curve, few enough to drag. */
export const MAX_CURVE_POINTS = 16;
/** Two points closer than this along x would make a cliff; the later one goes. */
export const MIN_CURVE_GAP = 0.02;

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
 * The curve through the points as a function of 0–1 input. Between points it
 * is a smooth monotone cubic (Fritsch–Carlson), so it never swings past the
 * points the way a plain spline does; outside them it stays level.
 */
export function curveFunction(
  points: readonly number[],
): (x: number) => number {
  const n = points.length / 2;
  const xs = Array.from({ length: n }, (_, i) => points[i * 2]);
  const ys = Array.from({ length: n }, (_, i) => points[i * 2 + 1]);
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
export function curveTable(points: readonly number[]): Uint8ClampedArray {
  const at = curveFunction(points);
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) table[v] = Math.round(at(v / 255) * 255);
  return table;
}
