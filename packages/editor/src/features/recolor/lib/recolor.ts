import { type Recolor, recolorSteps } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/**
 * Recolor Artwork: the colors of layers `ids` (all when empty) mapped to
 * others or shifted in hue, saturation and lightness. One undo; the ids
 * of the steps changed, or null when no color changed.
 */
export function recolorLayers(
  photoId: string,
  ids: string[],
  change: Recolor,
): string[] | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => recolorSteps(photo, ids, change)) ?? null
  );
}
