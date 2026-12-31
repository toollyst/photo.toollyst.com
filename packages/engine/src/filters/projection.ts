/*
 * How a wide lens lays what is far off its axis on a flat picture, taken
 * back: a face near the edge of a group photo is drawn stretched outward,
 * with no fault of the lens. One formula for the whole picture, by how much
 * (`k`, how far off the axis the picture's corner is, as a tangent), never
 * one for a face and another for what is round it. Places are half
 * diagonals from the middle, and the picture always stays filled. Pure.
 */

import type { Size } from '../core/types';

/** What isn't bent by it: straight lines, level and upright, or round faces. */
export type ProjectionKeeps = 'lines' | 'faces';

/** Half the diagonal of a 36 × 24 mm frame, which 35 mm equivalents are of. */
const HALF_DIAGONAL_MM = Math.hypot(18, 12);
/** What the whole of the slider takes back: a lens of this 35 mm equivalent. */
const WIDEST_MM = 12;

/** How far off the axis the corner is that `amount` of the slider takes back, as a tangent. */
const cornerOf = (amount: number) =>
  ((Math.max(0, Math.min(100, amount)) / 100) * HALF_DIAGONAL_MM) / WIDEST_MM;

/** Half a picture's width and height, in half diagonals. */
export const halfOf = ({ width, height }: Size) => {
  const long = Math.hypot(width, height);
  return { x: width / long, y: height / long };
};

/** How far off the axis the corner is of a photo taken at `focal35` mm, as a tangent. */
export const stretchOfLens = (focal35: number) =>
  HALF_DIAGONAL_MM / Math.max(1, focal35);

export type ProjectionPlan = {
  /** The corner's tangent; 0: nothing is done. */
  k: number;
  round: boolean;
  /** How large the result is laid, so it just fills the picture. */
  fill: number;
};

export function projectionPlan(
  amount: number,
  keeps: ProjectionKeeps,
  half: { x: number; y: number },
): ProjectionPlan {
  const k = cornerOf(amount);
  const round = keeps === 'faces';
  if (!(k > 0)) return { k: 0, round, fill: 1 };
  // The corner is drawn in the most of a round one, the ends of the long
  // side of the other.
  const long = Math.max(half.x, half.y);
  const fill = round
    ? (2 * (Math.sqrt(1 + k * k) - 1)) / (k * k)
    : Math.asinh(k * long) / (k * long);
  return { k, round, fill };
}

/** Past everything: no picture is this far from its middle. */
const NOWHERE = 1e6;

/** From a place of the result to the one of the picture it shows. */
export function projectionBack(
  { k, round, fill }: ProjectionPlan,
  u: number,
  v: number,
): [number, number] {
  if (!k) return [u, v];
  const x = u * fill;
  const y = v * fill;
  if (round) {
    const left = 1 - (k * k * (x * x + y * y)) / 4;
    return left > 1e-6 ? [x / left, y / left] : [x * NOWHERE, y * NOWHERE];
  }
  return [Math.sinh(k * x) / k, Math.sinh(k * y) / k];
}

/** Where a place of the picture is in the result. */
export function projectionTo(
  { k, round, fill }: ProjectionPlan,
  x: number,
  y: number,
): [number, number] {
  if (!k) return [x, y];
  if (round) {
    const by = 2 / (1 + Math.sqrt(1 + k * k * (x * x + y * y))) / fill;
    return [x * by, y * by];
  }
  return [Math.asinh(k * x) / k / fill, Math.asinh(k * y) / k / fill];
}

/**
 * How stretched something round is drawn at a place of the picture (its
 * longest way over its shortest, 1: as it is), taken by a lens whose
 * corner's tangent is `lens`, once `plan` is done to it.
 */
export function stretchAt(
  plan: ProjectionPlan,
  lens: number,
  x: number,
  y: number,
): number {
  // Two short ways round the ray that meets the place, both as long.
  const ray = [lens * x, lens * y, 1];
  const long = Math.hypot(...ray);
  const [a, b, c] = ray.map((n) => n / long);
  const flat = Math.hypot(a, c);
  const ways = [
    [c / flat, 0, -a / flat],
    [(-a * b) / flat, flat, (-b * c) / flat],
  ];
  const step = 1e-4;
  const [p, q] = ways.map((way) => {
    const at = (by: number) => {
      const z = c + way[2] * by;
      return projectionTo(
        plan,
        (a + way[0] * by) / z / lens,
        (b + way[1] * by) / z / lens,
      );
    };
    const [from, to] = [at(-step), at(step)];
    return [(to[0] - from[0]) / 2 / step, (to[1] - from[1]) / 2 / step];
  });
  const sum = p[0] ** 2 + p[1] ** 2 + q[0] ** 2 + q[1] ** 2;
  const area = Math.abs(p[0] * q[1] - p[1] * q[0]);
  const apart = Math.sqrt(Math.max(0, sum * sum - 4 * area * area));
  return Math.sqrt((sum + apart) / Math.max(1e-12, sum - apart));
}

/** A face drawn less stretched than this looks as it is. */
export const NOT_STRETCHED = 1.05;
/** What more of the slider has to gain, to be asked for. */
const WORTH = 0.01;

/**
 * The least of the slider that brings the most stretched of `places` (faces,
 * half diagonals from the middle) as near to how it is as any of it can, of
 * a photo taken at `focal35` mm. Null when none is stretched to be seen.
 */
export function projectionFor(
  places: readonly (readonly [number, number])[],
  focal35: number,
  keeps: ProjectionKeeps,
  half: { x: number; y: number },
): number | null {
  const lens = stretchOfLens(focal35);
  const worst = (amount: number) => {
    const plan = projectionPlan(amount, keeps, half);
    return places.reduce(
      (most, [x, y]) => Math.max(most, stretchAt(plan, lens, x, y)),
      1,
    );
  };
  if (worst(0) < NOT_STRETCHED) return null;
  const all = Array.from({ length: 101 }, (_, amount) => worst(amount));
  const best = Math.min(...all);
  return all.findIndex((n) => n <= best + WORTH);
}
