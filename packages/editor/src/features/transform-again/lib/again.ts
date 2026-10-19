import { transformAgain as again, transformOf } from '@photo/doc';

import { layerFrame, usePhotoStore } from '../../../entities/photo';

/**
 * Illustrator's Transform Again (⌘D): the last edit that only moved,
 * scaled, turned or mirrored things, newest first in the photo's undo
 * history, done again to `ids`, or to copies of them made first (`copy`).
 * One undo; the ids moved (the copies when it copied), or null when there
 * is no such edit or nothing moved.
 */
export function transformAgain(
  photoId: string,
  ids: string[],
  { copy = false }: { copy?: boolean } = {},
): string[] | null {
  const store = usePhotoStore.getState();
  const photo = store.photos[photoId];
  if (!photo) return null;
  const frame = layerFrame(photo);
  const history = store.undoStack[photoId] ?? [];
  for (let k = history.length - 1; k >= 0; k--) {
    const { before, after } = history[k];
    const recipe = transformOf(before, after, frame);
    if (!recipe) continue;
    return (
      store.edit(photoId, (now) =>
        again(now, ids, { ...recipe, copy }, frame),
      ) ?? null
    );
  }
  return null;
}
