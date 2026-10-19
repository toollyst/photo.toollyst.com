import { type AppearanceChange, editAppearance } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/**
 * Illustrator's Appearance: a shape's, path's or text's more fills and
 * strokes added, changed, duplicated, moved, removed or cleared. One undo
 * (a value dragged merges into one); the place of the entry it touched
 * (−1 when cleared), or null when nothing changed.
 */
export function changeAppearance(
  photoId: string,
  stepId: string,
  change: AppearanceChange,
): number | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => editAppearance(photo, stepId, change)) ?? null
  );
}
