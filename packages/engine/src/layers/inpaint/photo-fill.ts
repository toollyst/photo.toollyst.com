import type { Size } from '../../core/types';
import {
  filledFromPhotos,
  NO_PHOTO,
  type OtherShot,
  placedShots,
  SHARED_SIDE,
} from '../../retouch/from-photos';
import type { LevelPixels, PixelBox } from '../../retouch/pixels';
import { grayOf } from '../../stack/panorama';
import type { FillPart } from './parts';

/*
 * Worker only. Holes filled from other open photos of the scene, for both
 * engines: each reads the picture and the photos its own way, the rest is
 * worked out in floats (`retouch/from-photos.ts`).
 */

/** A picture either engine reads: a box of it as levels, at a size. */
export type ReadPicture = Size & {
  read: (box: PixelBox, width: number, height: number) => Promise<LevelPixels>;
};

const grayAt = async (from: ReadPicture, side: number) => {
  const { width, height } = from;
  const by = Math.min(1, side / Math.max(width, height));
  return grayOf(
    await from.read(
      { x: 0, y: 0, width, height },
      Math.max(8, Math.round(width * by)),
      Math.max(8, Math.round(height * by)),
    ),
  );
};

/** Lines `photos` up with `picture`, once for all its holes; what comes back fills one, given what is round it. */
export async function photoFill(
  picture: ReadPicture,
  photos: readonly ReadPicture[],
  check: () => void,
): Promise<(part: FillPart, around: LevelPixels) => Promise<LevelPixels>> {
  if (!photos.length) throw new Error(NO_PHOTO);
  const shots = photos.map(
    (photo): OtherShot => ({
      ...photo,
      gray: (side) => grayAt(photo, side),
    }),
  );
  const placed = await placedShots(
    picture,
    await grayAt(picture, SHARED_SIDE),
    shots,
    check,
  );
  return ({ area, own, hole }, around) =>
    filledFromPhotos({ area, around, hole: own, unseen: hole }, placed, check);
}
