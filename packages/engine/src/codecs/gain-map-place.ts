import type { HeifTransform } from './heif-file';

/*
 * Where a place of the front picture, as a viewer turns it, is in its gain
 * map, which is kept unturned beside it. Places are 0–1 both ways, so the
 * two may be of different sizes. Pure.
 */

/** `x = a·X + b·Y + c`, `y = d·X + e·Y + f`. */
export type GainPlace = readonly [
  a: number,
  b: number,
  c: number,
  d: number,
  e: number,
  f: number,
];

/** By a JPEG's Exif orientation, 1 to 8. */
const TURNED: Record<number, GainPlace> = {
  1: [1, 0, 0, 0, 1, 0],
  2: [-1, 0, 1, 0, 1, 0],
  3: [-1, 0, 1, 0, -1, 1],
  4: [1, 0, 0, 0, -1, 1],
  5: [0, 1, 0, 1, 0, 0],
  6: [0, 1, 0, -1, 0, 1],
  7: [0, -1, 1, -1, 0, 1],
  8: [0, -1, 1, 1, 0, 0],
};

export const placeOfOrientation = (orientation: number): GainPlace =>
  TURNED[orientation] ?? TURNED[1];

/** `then` after `first`. */
const after = (
  [a, b, c, d, e, f]: GainPlace,
  [g, h, i, j, k, l]: GainPlace,
): GainPlace => [
  g * a + h * d,
  g * b + h * e,
  g * c + h * f + i,
  j * a + k * d,
  j * b + k * e,
  j * c + k * f + l,
];

/** By a HEIF file's turns and mirrors, in the order a viewer applies them. */
export const placeOfTransforms = (
  transforms: readonly HeifTransform[],
): GainPlace =>
  transforms.reduceRight<GainPlace>((place, transform) => {
    // Quarter turns anticlockwise, undone.
    const turned = [1, 8, 3, 6];
    const undone =
      transform.kind === 'turn'
        ? turned[transform.quarters & 3]
        : transform.axis
          ? 2
          : 4;
    return after(place, TURNED[undone]);
  }, TURNED[1]);
