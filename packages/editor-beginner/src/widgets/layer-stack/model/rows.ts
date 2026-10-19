import { type Photo, usePhotoStore } from '@photo/editor';

import type { StackRow } from '../lib/stack-rows';

/** Hides or shows a row's layer (a step, or a whole layer). */
export function toggleHidden(
  photoId: string,
  hide: NonNullable<StackRow['hide']>,
) {
  const store = usePhotoStore.getState();
  if (hide.groupId) store.toggleGroup(photoId, hide.groupId);
  else if (hide.index !== undefined) store.toggleStep(photoId, hide.index);
}

/** Picks a row: its layer. */
export function chooseRow(photo: Photo, row: StackRow) {
  usePhotoStore.getState().select(photo.id, row.select);
}
