import type { Stroke } from '../core/types';
import type { PixelBox } from './pixels';

/** The brush diameter of a stroke in pixels of a width × height picture. */
export const brushPixels = (stroke: Stroke, width: number, height: number) =>
  (stroke.size / 100) * Math.min(width, height);

/**
 * The pixels a stroke can touch on a width × height picture, with its soft
 * edge (painted as a blur of a quarter of the brush per 100 softness, which
 * fades out within three times that) and `margin` more each way.
 */
export function strokeBounds(
  stroke: Stroke,
  width: number,
  height: number,
  margin = 0,
): PixelBox {
  const brush = brushPixels(stroke, width, height);
  const blur = ((brush / 2) * (stroke.soft ?? 0)) / 100 / 2;
  // Laid in dabs, it goes through its points as a curve, a little past them.
  const curve = stroke.brush ? brush / 4 : 0;
  const reach = brush / 2 + 3 * blur + curve + 1 + margin;
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  const { points } = stroke;
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i] * width;
    const y = points[i + 1] * height;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const x = Math.floor(left - reach);
  const y = Math.floor(top - reach);
  return {
    x,
    y,
    width: Math.ceil(right + reach) - x,
    height: Math.ceil(bottom + reach) - y,
  };
}

/**
 * How far a copying stroke reaches for its pixels, in whole pixels of a
 * width × height picture (so nothing is resampled): its source point less
 * its first point. Null for a stroke without a source.
 */
export function strokeShift(
  stroke: Stroke,
  width: number,
  height: number,
): { dx: number; dy: number } | null {
  if (!stroke.from || stroke.points.length < 2) return null;
  return {
    dx: Math.round((stroke.from.x - stroke.points[0]) * width),
    dy: Math.round((stroke.from.y - stroke.points[1]) * height),
  };
}
