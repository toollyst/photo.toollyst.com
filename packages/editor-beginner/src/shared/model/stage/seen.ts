import {
  cropGroundOf,
  type Photo,
  pictureOnPhoto,
  useShownPicture,
} from '@photo/editor';
import { applyAffine, invertAffine } from '@photo/engine';

import { type Kept, useFraming } from '../framing';

/** What is under a place on the photo while its crop is in hand: a picture, the place in its pixels, and how many of them a pixel of the photo is. */
export type Seen = {
  picture: ImageBitmap;
  middle: { x: number; y: number; scale: number };
};

type Place = { x: number; y: number };

/** The same of one of the pictures kept, where the place is on it. */
function seenIn(
  photo: Photo,
  on: ReturnType<typeof cropGroundOf>['on'],
  { picture, of }: Kept,
  { x, y }: Place,
): Seen | null {
  const place = pictureOnPhoto(photo, of, on);
  const back = place && invertAffine(place.map);
  if (!back) return null;
  const { from, to } = place;
  const [px, py] = applyAffine(back, x * to.width, y * to.height);
  if (px < 0 || py < 0 || px > from.width || py > from.height) return null;
  const scale = picture.width / from.width;
  return { picture, middle: { x: px * scale, y: py * scale, scale } };
}

/** What a finger hides at a place (0–1 of what the crop's frame is on); null while there is no picture of it. */
export function useSeen(photo: Photo, at: Place | null): Seen | null {
  const { whole, own, photoId } = useFraming();
  const kept = photoId === photo.id ? [own, whole].flatMap((e) => e ?? []) : [];
  const shown = useShownPicture(photo.id, !!at && !kept.length);
  if (!at) return null;
  if (!kept.length) {
    return (
      shown && {
        picture: shown,
        middle: {
          x: at.x * shown.width,
          y: at.y * shown.height,
          scale: shown.width / photo.source.width,
        },
      }
    );
  }
  const { on } = cropGroundOf(photo, null);
  for (const each of kept) {
    const seen = seenIn(photo, on, each, at);
    if (seen) return seen;
  }
  return null;
}
