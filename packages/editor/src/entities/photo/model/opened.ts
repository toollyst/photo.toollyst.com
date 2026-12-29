import { forgetOpenedSmaller } from '../lib/opened-smaller';
import { usePhotoStore } from './store';

/** Each open photo's `updatedAt` as it opened, by photo id. */
const asOpened = new Map<string, number>();

/** Notes a photo as it opens: what "edited since it opened" compares with. `still`: it goes on opening. */
export function noteOpened(photoId: string, updatedAt: number, still = false) {
  if (still || !asOpened.has(photoId)) asOpened.set(photoId, updatedAt);
}

/** The photo closed. */
export function forgetOpened(photoId: string) {
  asOpened.delete(photoId);
  forgetOpenedSmaller(photoId);
}

/**
 * Whether the photo was edited since it opened in this window: what only
 * this window has until its work is kept.
 */
export function editedSinceOpen(photoId: string): boolean {
  const photo = usePhotoStore.getState().photos[photoId];
  return !!photo && photo.updatedAt !== asOpened.get(photoId);
}
