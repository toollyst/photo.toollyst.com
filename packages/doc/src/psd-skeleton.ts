import type { Size } from '@photo/engine';

import type { PsdLayer, PsdPixels } from './files/psd';
import type { PsdShape } from './files/psd-shape';

/*
 * A deep Photoshop file is written in two: ag-psd writes everything the
 * document says around empty channels, and the engine puts the pixels in
 * (`deepenPsd`). ag-psd allocates by the document's size, so it is given a
 * skeleton: a document of 1 × 1 pixels, each layer at its true box. What
 * would come out different from the full-size document is said here: a
 * layer's channels, the document's transparency, and a vector mask's
 * points, the one thing ag-psd divides by the document's size. The PSB
 * choice past 30,000 px must be made from the true size too.
 */

/** The size of the document a skeleton is. */
export const SKELETON_SIZE: Size = { width: 1, height: 1 };

/**
 * A pixel layer's channels with nothing in them: red, green, blue, and its
 * transparency unless `opaque`. ag-psd leaves that out only for an opaque
 * layer that is the first in the file (a background).
 */
export const skeletonChannels = (
  opaque: boolean,
): NonNullable<PsdLayer['rawData']> => ({
  channels: (opaque ? [0, 1, 2] : [-1, 0, 1, 2]).map((id) => ({
    id,
    compression: 0,
  })),
});

/** The document's own picture: one pixel, see-through or not as the document is. */
export const skeletonPicture = (opaque: boolean): PsdPixels => ({
  ...SKELETON_SIZE,
  data: Uint8ClampedArray.of(0, 0, 0, opaque ? 255 : 0),
});

/** A shape drawn at `frame`, its outline's points as shares of it: pixels of a 1 × 1 document. */
export function skeletonShape(shape: PsdShape, frame: Size): PsdShape {
  const { vectorMask } = shape;
  if (!vectorMask) return shape;
  return {
    ...shape,
    vectorMask: {
      ...vectorMask,
      paths: vectorMask.paths.map((path) => ({
        ...path,
        knots: path.knots.map((knot) => ({
          ...knot,
          points: knot.points.map(
            (value, k) => value / (k % 2 ? frame.height : frame.width),
          ),
        })),
      })),
    },
  };
}
