import { openClippingPath } from '@photo/doc';
import type { ClippingPath } from '@photo/engine';

import { usePhotoStore } from '../../../entities/photo';

/** The path a file is cut out by (Photoshop's Clipping Path, `clippingPathOf`), as a hidden path of the photo just opened from it. Part of opening it. */
export function openClipping(photoId: string, clipping: ClippingPath | null) {
  if (!clipping) return;
  usePhotoStore
    .getState()
    .openWith(photoId, (photo) => openClippingPath(photo, clipping));
}
