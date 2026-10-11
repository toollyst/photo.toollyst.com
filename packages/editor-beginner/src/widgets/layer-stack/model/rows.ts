import {
  momentOf,
  type Photo,
  projectMaking,
  showMoment,
  usePhotoStore,
  useReplayStore,
} from '@photo/editor';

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

/**
 * Picks a row: its layer, or, while a sample is replayed, the photo as it
 * was when that layer came in.
 */
export function chooseRow(photo: Photo, row: StackRow) {
  const replaying = useReplayStore.getState().photoId === photo.id;
  const making = replaying ? projectMaking(photo.id) : null;
  const { select } = row;
  if (making && (select.kind === 'step' || select.kind === 'group')) {
    const at = momentOf(
      making,
      select.kind === 'step'
        ? { stepId: select.stepId }
        : { groupId: select.groupId },
    );
    if (at >= 0) return showMoment(at);
  }
  usePhotoStore.getState().select(photo.id, select);
}
