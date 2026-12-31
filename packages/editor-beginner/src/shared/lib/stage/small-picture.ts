import {
  type Photo,
  type PhotoResults,
  usePhotoStore,
  zoneSpans,
} from '@photo/editor';
import { renderEngine, type Size } from '@photo/engine';

import { coverSide, middleOf } from '../tile-picture';

/** Whether a photo is being calculated, or was opened again and not calculated yet. */
export function isCalculating(photoId: string): boolean {
  const { photos, results, computing } = usePhotoStore.getState();
  const result = results[photoId];
  return (
    !!computing[photoId] ||
    (!!photos[photoId]?.steps.length &&
      result?.output === undefined &&
      !result?.failed)
  );
}

/** The last layer step with a result, whose picture is the finished one. */
export function finishedStep(
  photo: Photo,
  results: PhotoResults | undefined = usePhotoStore.getState().results[
    photo.id
  ],
): string {
  const [, end] = zoneSpans(photo).layer;
  return (
    photo.steps.slice(0, end).findLast(({ id }) => results?.steps[id])?.id ??
    'source'
  );
}

/**
 * An open photo's picture after a step (`source`: as it was opened), its
 * middle in the box's shape at the box's pixels. `preview`: of the picture
 * the stage shows while an edit goes on, where the photo has one. Null when
 * the photo is gone; throws while the step has no picture yet.
 */
export async function smallPicture(
  photoId: string,
  step: string,
  box: Size,
  { preview = false }: { preview?: boolean } = {},
): Promise<{ canvas: OffscreenCanvas; pixels: ImageData } | null> {
  const { photos, results } = usePhotoStore.getState();
  const photo = photos[photoId];
  if (!photo) return null;
  // The worker may not have it yet: it is what the first run opens.
  void renderEngine.open(photoId, photo.source.blob);
  const size = results[photoId]?.steps[step] ?? photo.source;
  const picture = await renderEngine.frame(photoId, step, {
    maxSide: coverSide(size, box),
    preview,
  });
  try {
    const { x, y, width, height } = middleOf(picture, box);
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(picture, -x, -y);
    return { canvas, pixels: context.getImageData(0, 0, width, height) };
  } finally {
    picture.close();
  }
}
