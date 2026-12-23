import {
  type Photo,
  renderSteps,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';
import { renderEngine, type Size } from '@photo/engine';

import { itemById } from '../model/items';
import {
  coverSide,
  isPlain,
  middleOf,
  type TilePictureDeps,
} from './tile-picture';

/** The last layer step with a result, whose picture is the finished one. */
function finishedKey(photo: Photo): string {
  const { results } = usePhotoStore.getState();
  const [, end] = zoneSpans(photo).layer;
  const drawn = results[photo.id]?.steps;
  return (
    photo.steps.slice(0, end).findLast((step) => drawn?.[step.id])?.id ??
    'source'
  );
}

/** The finished photo's middle in the box's shape, at the box's pixels. */
async function smallCopy(photoId: string, box: Size): Promise<Blob | null> {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return null;
  const key = finishedKey(photo);
  const size = results[photoId]?.steps[key] ?? photo.source;
  const picture = await renderEngine.frame(photoId, key, {
    maxSide: coverSide(size, box),
  });
  try {
    const { x, y, width, height } = middleOf(picture, box);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(picture, -x, -y);
    const { data } = context.getImageData(0, 0, width, height);
    // PNG: keeps what is clear, and loses nothing before the effect.
    return isPlain(data) ? null : canvas.convertToBlob({ type: 'image/png' });
  } finally {
    picture.close();
  }
}

let drawn = 0;

/** The tile's layer on the small copy; null when it couldn't be drawn. */
async function drawTile(source: Blob, id: string): Promise<Blob | null> {
  const item = itemById(id);
  if (!item?.preview) return null;
  let failed = false;
  drawn += 1;
  const picture = await renderSteps(
    `add-tile:${drawn}`,
    source,
    [item.preview],
    {
      missing: () => {
        failed = true;
      },
    },
  );
  // A layer that failed hands the photo through: not a picture of it.
  return failed ? null : picture;
}

/** What the tiles' pictures of a photo are made with (`TilePictures`). */
export const photoPictures = (photoId: string): TilePictureDeps => ({
  source: (box) => smallCopy(photoId, box),
  draw: drawTile,
  busy: () => {
    const { photos, results, computing } = usePhotoStore.getState();
    const result = results[photoId];
    return (
      !!computing[photoId] ||
      // Opened again from Recent: nothing computed yet.
      (!!photos[photoId]?.steps.length &&
        result?.output === undefined &&
        !result?.failed)
    );
  },
  version: () => {
    const { photos, results } = usePhotoStore.getState();
    const photo = photos[photoId];
    if (!photo) return null;
    const key = finishedKey(photo);
    return `${key}:${results[photoId]?.steps[key]?.chain ?? photo.source.url}`;
  },
  toUrl: (picture) => URL.createObjectURL(picture),
  forgetUrl: (url) => URL.revokeObjectURL(url),
});
