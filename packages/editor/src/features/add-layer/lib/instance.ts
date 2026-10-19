import { addInstance as instanceOf } from '@photo/doc';
import type { Placement } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';

/**
 * A new layer on top drawing the layer `of` again (a symbol instance, a
 * linked smart object): change the original and it changes. `placement`
 * moves it from where the original is. Its step id, or null.
 */
export function addInstance(
  photoId: string,
  of: string,
  placement?: Placement,
): string | null {
  return (
    usePhotoStore
      .getState()
      .edit(photoId, (photo) => instanceOf(photo, of, placement)) ?? null
  );
}
