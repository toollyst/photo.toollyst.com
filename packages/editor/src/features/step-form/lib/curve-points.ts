import {
  type Curve,
  type CurveChannel,
  clamp,
  curveFunction,
  curveTable,
  MAX_CURVE_POINTS,
  MIN_CURVE_GAP,
  normalizeCurve,
} from '@photo/engine';

/*
 * The points of one channel's curve, 0–1 across and up: which one a press
 * takes, where a new one goes and how far each moves. The curve in the
 * column and picking a tone on the photo go by the same. Pure.
 */

export type Points = readonly number[];

/** A press this near a point takes it: another so close would make a cliff. */
const BESIDE = 0.02;

export const pointCount = (points: Points) => points.length / 2;
export const pointOf = (points: Points, index: number) =>
  ({ x: points[index * 2], y: points[index * 2 + 1] }) as const;

/**
 * The point a press at `x` takes: the nearest one closer than two points
 * may be, the end it is past, or, with as many points as a curve has, the
 * nearest. Null where a new one goes.
 */
export function pointAt(points: Points, x: number): number | null {
  const last = pointCount(points) - 1;
  let nearest = 0;
  for (let i = 1; i <= last; i++) {
    const nearer =
      Math.abs(points[i * 2] - x) < Math.abs(points[nearest * 2] - x);
    if (nearer) nearest = i;
  }
  const beside = Math.abs(points[nearest * 2] - x) < BESIDE;
  const past = x <= points[0] || x >= points[last * 2];
  return beside || past || last + 1 >= MAX_CURVE_POINTS ? nearest : null;
}

/** The curve with a point on it at `x`, which bends nothing yet, or the one a press there takes. */
export function withPointAt(
  points: Points,
  x: number,
  free = false,
): { points: Points; index: number } {
  const taken = pointAt(points, x);
  if (taken !== null) return { points, index: taken };
  const after = Array.from(
    { length: pointCount(points) },
    (_, i) => points[i * 2],
  ).findIndex((each) => each > x);
  const next = [...points];
  next.splice(after * 2, 0, x, curveFunction(points, free)(x));
  return { points: next, index: after };
}

/** A point moved to a place, or as near as its neighbors let it come. */
export function withPointMoved(
  points: Points,
  index: number,
  to: { x: number; y: number },
): Points {
  const next = [...points];
  const last = pointCount(points) - 1;
  const least = index > 0 ? points[(index - 1) * 2] + MIN_CURVE_GAP : 0;
  const most = index < last ? points[(index + 1) * 2] - MIN_CURVE_GAP : 1;
  next[index * 2] = clamp(to.x, least, most);
  next[index * 2 + 1] = clamp(to.y, 0, 1);
  return next;
}

/** The two ends stay: they set where black and white go. */
export const isRemovable = (points: Points, index: number) =>
  index > 0 && index < pointCount(points) - 1;

export const withoutPoint = (points: Points, index: number): Points =>
  points.filter((_, i) => i !== index * 2 && i !== index * 2 + 1);

export const withChannel = (
  curve: Curve,
  channel: CurveChannel,
  points: Points,
): Curve => ({ ...curve, [channel]: normalizeCurve(points) });

/**
 * What a level becomes before it reaches a channel's points: the engine
 * takes the parametric curve first, then a color's own, then the one for
 * all of them. A table for each color, 0–255 to 0–255.
 */
export function tablesBefore(
  curve: Curve,
  channel: CurveChannel,
  parametric: ArrayLike<number>,
  free = false,
): Record<'red' | 'green' | 'blue', Uint8ClampedArray> {
  const through = (color: 'red' | 'green' | 'blue') => {
    const own = channel === 'rgb' ? curveTable(curve[color], free) : null;
    return Uint8ClampedArray.from(parametric, (v) => (own ? own[v] : v));
  };
  return {
    red: through('red'),
    green: through('green'),
    blue: through('blue'),
  };
}
