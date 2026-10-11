import type { PhotoRef } from '@photo/platform';

import { usePhotoStore } from './store';

/**
 * Where an open photo's pixels came from, so its work can find them again
 * instead of keeping a copy (docs/release-plan.md §5a):
 * - `file`: the file it was opened from, as the person had it (a HEIC photo
 *   before it was converted, a project file whose photo is inside). `ref`
 *   is the device's reference to it once remembered, null when the device
 *   can't find it again (a pasted picture), unset until asked.
 * - `canvas`: made by the app, so made again: a blank canvas of one color
 *   (`background`), or clear (null) as drawings and Photoshop files open.
 * - `sample`: the photo of a sample (`id`), opened from it again. `asOpened`
 *   is the photo's `updatedAt` as the sample opened, so untouched it is
 *   still just the sample; null when it opened as a work made from one.
 */
export type PhotoOrigin =
  | { kind: 'file'; file: File; ref?: PhotoRef | null }
  | { kind: 'canvas'; background: string | null }
  | { kind: 'sample'; id: string; asOpened: number | null };

const origins = new Map<string, PhotoOrigin>();

/** Notes where a photo came from, when it opens. */
export function setPhotoOrigin(photoId: string, origin: PhotoOrigin) {
  origins.set(photoId, origin);
}

/** Where the photo came from; null when nobody said. */
export const photoOrigin = (photoId: string): PhotoOrigin | null =>
  origins.get(photoId) ?? null;

/**
 * The sample the photo is, while it is just that sample as it opened (no
 * edit yet); null for any other photo, and for a sample once edited.
 */
export function untouchedSample(photoId: string): string | null {
  const origin = origins.get(photoId);
  if (origin?.kind !== 'sample' || origin.asOpened === null) return null;
  const photo = usePhotoStore.getState().photos[photoId];
  return photo && photo.updatedAt === origin.asOpened ? origin.id : null;
}

/** The photo closed: nothing more to find for it. */
export function forgetPhotoOrigin(photoId: string) {
  origins.delete(photoId);
}
