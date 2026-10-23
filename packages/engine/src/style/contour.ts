import { type Alpha, blankLike, isFloat, type Levels } from './alpha';

/*
 * Photoshop's contours: a curve a layer style effect's fade goes through,
 * input 0–1 (none of it to all of it) to output 0–1. Linear leaves the
 * fade as it is; the rest ring it, round it or step it. The presets are
 * Photoshop's own by name, drawn from simple formulas.
 */

export const CONTOURS = [
  'linear',
  'cone',
  'cone-inverted',
  'gaussian',
  'half-round',
  'ring',
  'ring-double',
  'rolling-slope',
  'rounded-steps',
  'sawtooth',
  'cove-deep',
  'cove-shallow',
] as const;

export type ContourName = (typeof CONTOURS)[number];

const clamp = (t: number) => Math.max(0, Math.min(1, t));

const CURVES: Record<ContourName, (t: number) => number> = {
  linear: (t) => t,
  // Up to the middle and down again.
  cone: (t) => 1 - Math.abs(1 - 2 * t),
  'cone-inverted': (t) => Math.abs(1 - 2 * t),
  // An S: slow at both ends.
  gaussian: (t) => 0.5 - 0.5 * Math.cos(Math.PI * t),
  // A quarter circle: up fast, flat at the top.
  'half-round': (t) => Math.sqrt(1 - (1 - t) ** 2),
  // A soft hump in the middle.
  ring: (t) => Math.sin(Math.PI * t) ** 2,
  'ring-double': (t) => Math.sin(2 * Math.PI * t) ** 2,
  // Down from full, a slope with a shoulder.
  'rolling-slope': (t) => 1 - 0.5 * t - 0.5 * Math.sin((Math.PI * t) / 2) ** 2,
  // Four flat steps, rounded between.
  'rounded-steps': (t) => {
    const steps = 4;
    const at = t * steps;
    const base = Math.min(steps - 1, Math.floor(at));
    const s = clamp(at - base);
    return (base + s * s * (3 - 2 * s)) / steps;
  },
  sawtooth: (t) => (t >= 1 ? 1 : (t * 2) % 1),
  'cove-deep': (t) => t ** 3,
  'cove-shallow': (t) => t ** 1.6,
};

/** A contour's curve by name (linear when unknown). */
export const contourCurve = (name: string): ((t: number) => number) =>
  CURVES[name as ContourName] ?? CURVES.linear;

/**
 * `alpha` through the contour `name`: as it is for linear. Bytes go
 * through a table of the 256 levels; floats through the curve itself.
 */
export function contoured<D extends Levels>(
  alpha: Alpha<D>,
  name: string,
): Alpha<D> {
  if (!(name in CURVES) || name === 'linear') return alpha;
  const curve = contourCurve(name);
  const data = blankLike(alpha.data, alpha.data.length);
  if (isFloat(alpha.data)) {
    for (let p = 0; p < data.length; p++) {
      data[p] = clamp(curve(alpha.data[p] / 255)) * 255;
    }
    return { ...alpha, data };
  }
  const table = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++)
    table[v] = Math.round(clamp(curve(v / 255)) * 255);
  for (let p = 0; p < data.length; p++) data[p] = table[alpha.data[p]];
  return { ...alpha, data };
}
