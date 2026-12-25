import {
  cropGround,
  isStepOn,
  layerCanvas,
  type PhotoDocument,
  type PhotoSize,
  type PictureOn,
  pictureOn,
  type Step,
  stepZone,
  underPerspective,
  type WholeUnder,
  wholeOf,
  withoutSizing,
} from '@photo/doc';
import type { FrameKey, Size } from '@photo/engine';
import { useShallow } from 'zustand/react/shallow';

import { inputAt, outputOf } from '../model/selectors';
import { type PhotoStore, usePhotoStore } from '../model/store';
import type { Photo } from '../model/types';

/**
 * A step's full-size result, when it is the step as the document has it
 * now: none while the photo is being drawn, or while a preview of it is
 * newer.
 */
const drawnStep =
  (state: PhotoStore, photoId: string) =>
  (step: Step): Size | null => {
    if (state.computing[photoId]) return null;
    const results = state.results[photoId];
    const result = results?.steps[step.id];
    const preview = results?.previews?.[step.id];
    if (!result || (preview && preview.chain !== result.chain)) return null;
    return { width: result.width, height: result.height };
  };

/**
 * The picture a photo's layers draw on, in pixels of the photo at full
 * size, after its crops, resizes and turns: worked out from its document
 * (`layerCanvas`; or from `document`, what an agent proposed), so it is
 * right at once after an edit and while a large photo shows a preview
 * (RT-184). A step only drawing sizes (Trim, Center subject, Panorama, a
 * joined collage) takes its full-size result; while that is being drawn,
 * the picture as last drawn stands in (`frameSettled` waits for it).
 */
export function layerFrame(
  photo: Photo,
  document: Pick<PhotoDocument, 'steps' | 'groups'> = photo,
): Size {
  const state = usePhotoStore.getState();
  const known = layerCanvas(document, photo.source, drawnStep(state, photo.id));
  if (known) return known;
  const { steps } = document;
  const first = steps.findIndex((step) => stepZone(step) !== 'canvas');
  const { width, height } = inputAt(
    { ...photo, steps },
    state.results[photo.id],
    first < 0 ? steps.length : first,
  );
  return { width, height };
}

/**
 * The photo's size before its image size (the upscale and resize at the
 * end of its canvas steps): cropped, turned and framed, not enlarged yet.
 * Null while only drawing tells and it is being drawn.
 */
export function originalSize(
  photoId: string,
  state = usePhotoStore.getState(),
): Size | null {
  const photo = state.photos[photoId];
  if (!photo) return null;
  return layerCanvas(
    withoutSizing(photo),
    photo.source,
    drawnStep(state, photoId),
  );
}

/** How large a photo is, and what only drawing told of its steps' (`PhotoSize`). */
export const photoSize = (photo: Photo): PhotoSize => ({
  source: photo.source,
  drawn: drawnStep(usePhotoStore.getState(), photo.id),
});

/** The whole photo a frame (`under`) is put on (`wholeOf`): null when that is the photo as it shows. */
export const wholePhoto = (photo: Photo, under: WholeUnder) =>
  wholeOf(
    photo,
    under,
    photo.source,
    drawnStep(usePhotoStore.getState(), photo.id),
  );

/** What the crop's frame is put on (`cropGround`), the photo straightened to `angle` while that is under a hand. */
export const cropGroundOf = (photo: Photo, angle: number | null) =>
  cropGround(
    photo,
    photo.source,
    angle,
    drawnStep(usePhotoStore.getState(), photo.id),
  );

/** Where a picture drawn of a photo as `was` lies on it as `is` (`pictureOn`). */
export const pictureOnPhoto = (
  photo: Photo,
  was: Pick<PhotoDocument, 'steps' | 'groups'>,
  is: Pick<PhotoDocument, 'steps' | 'groups'>,
): PictureOn | null =>
  pictureOn(
    was,
    is,
    photo.source,
    drawnStep(usePhotoStore.getState(), photo.id),
  );

/** What the four corners of a photo's perspective crop are put on (`underPerspective`). */
export const perspectiveGround = (photo: Photo) =>
  underPerspective(
    photo,
    photo.source,
    drawnStep(usePhotoStore.getState(), photo.id),
  );

/** `originalSize`, as it becomes known. */
export const useOriginalSize = (photoId: string): Size | null =>
  usePhotoStore(useShallow((state) => originalSize(photoId, state)));

/**
 * Waits until `layerFrame` is the photo's full-size canvas: at once, unless
 * a step only drawing sizes is being drawn, then until the photo is
 * computed. Edits that write pixels wait on it first.
 */
export async function frameSettled(photoId: string): Promise<void> {
  const state = usePhotoStore.getState();
  const photo = state.photos[photoId];
  if (!photo) return;
  if (layerCanvas(photo, photo.source, drawnStep(state, photoId))) return;
  await state.computePhoto(photoId);
}

/**
 * Which frame is the picture under every layer: the last crop or resize on,
 * or the photo itself.
 */
export function layerFrameKey(photo: Photo): FrameKey {
  const first = photo.steps.findIndex((step) => stepZone(step) !== 'canvas');
  const canvas = photo.steps.slice(0, first < 0 ? photo.steps.length : first);
  return canvas.filter((step) => isStepOn(photo, step)).at(-1)?.id ?? 'source';
}

/**
 * An open photo's finished picture, width over height: the shape an image
 * layer drawing it whole takes in its box. 0 when it is not open.
 */
export function pictureAspect(photoId: string): number {
  const { photos, results } = usePhotoStore.getState();
  const other = photos[photoId];
  if (!other) return 0;
  const size = outputOf(other, results[photoId]);
  return size.height ? size.width / size.height : 0;
}
