import { type Photo, renderSteps, usePhotoStore } from '@photo/editor';
import type { Size } from '@photo/engine';

import {
  finishedStep,
  isCalculating,
  smallPicture,
} from '../../../shared/lib/stage/small-picture';
import {
  isPlain,
  type TilePictureDeps,
} from '../../../shared/lib/tile-picture';
import { itemById, otherPhoto } from '../model/items';

/** The finished photo's middle in the box's shape, at the box's pixels. */
async function smallCopy(photoId: string, box: Size): Promise<Blob | null> {
  const photo = usePhotoStore.getState().photos[photoId];
  const small =
    photo && (await smallPicture(photoId, finishedStep(photo), box));
  // PNG: keeps what is clear, and loses nothing before the effect.
  return small && !isPlain(small.pixels.data)
    ? small.canvas.convertToBlob({ type: 'image/png' })
    : null;
}

let drawn = 0;

/** The tile's layer on the small copy; null when it couldn't be drawn. */
async function drawTile(
  photoId: string,
  source: Blob,
  id: string,
): Promise<Blob | null> {
  const item = itemById(id);
  const preview = (await item?.previewOn?.(photoId)) ?? item?.preview;
  if (!preview) return null;
  let failed = false;
  drawn += 1;
  const picture = await renderSteps(`add-tile:${drawn}`, source, [preview], {
    missing: () => {
      failed = true;
    },
  });
  // A layer that failed hands the photo through: not a picture of it.
  return failed ? null : picture;
}

/** What the tiles' pictures of a photo are made with (`TilePictures`). */
export const photoPictures = (photoId: string): TilePictureDeps => ({
  source: (box) => smallCopy(photoId, box),
  draw: (source, id) => drawTile(photoId, source, id),
  busy: () => isCalculating(photoId),
  version: () => {
    const { photos, results } = usePhotoStore.getState();
    const photo = photos[photoId];
    if (!photo) return null;
    const pictureOf = (one: Photo) => {
      const key = finishedStep(one);
      return `${key}:${results[one.id]?.steps[key]?.chain ?? one.source.url}`;
    };
    // The one whose colors Match color would take shows on its tile too.
    const other = photos[otherPhoto(photoId) ?? ''];
    return [photo, ...(other ? [other] : [])].map(pictureOf).join(' ');
  },
  toUrl: (picture) => URL.createObjectURL(picture),
  forgetUrl: (url) => URL.revokeObjectURL(url),
});
