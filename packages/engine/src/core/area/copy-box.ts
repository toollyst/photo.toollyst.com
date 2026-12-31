import {
  invertAffine,
  multiplyAffine,
  scaleAffine,
  translateAffine,
} from '../place/affine';
import {
  FULL_PLACEMENT,
  isDistorted,
  isWholeFrame,
  placementAffine,
  placementFromAffine,
} from '../place/placement';
import type { Placement, Rect, Size } from '../types';

/*
 * Where a copy of a layer is drawn (the `instance` layer): what is in the
 * original's box lands in the copy's, and what reaches past the original's
 * (an outline, a shadow) reaches past the copy's as much. Pure: the canvas
 * and the GPU place the picture of the original by these.
 */

/** Room left past the original's box for an outline or a shadow, a share of its longer side. */
export const AROUND = 0.25;

/**
 * The box the whole picture of the original goes in, its own box `source`
 * landing in `placement`. Null when either is flat, or `placement` bends
 * what is in it: then only what is in the box can be drawn (`uprightBox`).
 */
export function copiedBox(
  placement: Placement,
  source: Placement,
  image: Size,
): Placement | null {
  if (isWholeFrame(source)) return placement;
  if (isDistorted(placement)) return null;
  const back = invertAffine(placementAffine(source, image));
  if (!back) return null;
  const whole = [
    placementAffine(placement, image),
    back,
    placementAffine(FULL_PLACEMENT, image),
  ].reduce(multiplyAffine);
  return placementFromAffine(whole, image, FULL_PLACEMENT);
}

/** `source` turned upright on a picture of its own, `around` (a share of its longer side) left on every side: that picture's size, and the box of the whole picture on it. */
export function uprightBox(source: Placement, image: Size, around = 0) {
  const width = Math.abs(source.width) * image.width;
  const height = Math.abs(source.height) * image.height;
  const margin = Math.round(around * Math.max(width, height));
  const size = {
    width: Math.max(1, Math.round(width) + 2 * margin),
    height: Math.max(1, Math.round(height) + 2 * margin),
  };
  const back = invertAffine(placementAffine(source, image));
  if (!back) return null;
  const box = placementFromAffine(
    [
      translateAffine(margin, margin),
      scaleAffine(width, height),
      back,
      placementAffine(FULL_PLACEMENT, image),
    ].reduce(multiplyAffine),
    size,
    FULL_PLACEMENT,
  );
  return box && { size, box, margin };
}

/**
 * How far what is drawn (`part`, on the upright picture) is stretched for
 * the copy's box, its corners kept: the same room past the box on every
 * side as the original has past its own.
 */
export function slicedScale(
  part: Rect,
  source: { size: Size; margin: number },
  placement: Placement,
  image: Size,
) {
  const grown = (across: 'width' | 'height') => {
    const own = source.size[across] - 2 * source.margin;
    const to = Math.abs(placement[across]) * image[across];
    return Math.max(1, part[across] + to - own) / part[across];
  };
  return { x: grown('width'), y: grown('height') };
}

/** The box on the picture of the upright picture stretched by `scale` (`slicedScale`), what was in the original's box in the copy's. */
export function slicedBox(
  part: Rect,
  scale: { x: number; y: number },
  source: { size: Size; margin: number },
  placement: Placement,
  image: Size,
): Placement | null {
  const width = Math.abs(placement.width) * image.width;
  const height = Math.abs(placement.height) * image.height;
  // The drawn part's near edges stay as far from the box's as they were.
  const x = part.x - source.margin - part.x * scale.x;
  const y = part.y - source.margin - part.y * scale.y;
  return placementFromAffine(
    [
      placementAffine(placement, image),
      scaleAffine(1 / width, 1 / height),
      translateAffine(x, y),
      scaleAffine(source.size.width * scale.x, source.size.height * scale.y),
    ].reduce(multiplyAffine),
    image,
    FULL_PLACEMENT,
  );
}
