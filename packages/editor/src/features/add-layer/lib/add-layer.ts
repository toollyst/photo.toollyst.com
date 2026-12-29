import { addLayer as layerEdit } from '@photo/doc';
import type { LayerChoice } from '@photo/engine-tools';
import { type Photo, usePhotoStore } from '../../../entities/photo';

/**
 * Adds by hand, as in Photoshop: an empty layer, or something on the
 * selected layer; text, images, shapes and fills get a layer of their own
 * when none is selected (the rules are doc's `addLayer`).
 * Returns the new step's id.
 */
export function addLayer(
  photo: Photo,
  choice: Pick<LayerChoice, 'toolId' | 'values' | 'name'>,
  /** Edits of this key after it are in its Undo. */
  key?: string,
): string | null {
  return (
    usePhotoStore.getState().edit(photo.id, (current, others) => {
      const edit = layerEdit(current, choice, others);
      return edit && { ...edit, ...(key ? { key } : {}) };
    }) ?? null
  );
}
