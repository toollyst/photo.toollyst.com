import { addLayer as layerEdit, nextLayerName } from '@photo/engine-director';
import type { LayerChoice, LayerPreset } from '@photo/engine-tools';
import { type Photo, usePhotoStore } from '../../../entities/photo';

export { nextLayerName };

/**
 * Adds by hand, as in Photoshop: an empty layer, or something on the
 * selected layer; text, images, shapes and fills get a layer of their own
 * when none is selected (the rules are engine-director's `addLayer`).
 * Returns the new step's id.
 */
export function addLayer(
  photo: Photo,
  choice: Pick<LayerChoice, 'toolId' | 'values' | 'name'>,
): string | null {
  return (
    usePhotoStore
      .getState()
      .edit(photo.id, (current, others) =>
        layerEdit(current, choice, others),
      ) ?? null
  );
}

/** A ready-made layer, everything on it set up, above the selection. */
export const addLayerPreset = (photo: Photo, preset: LayerPreset) =>
  usePhotoStore
    .getState()
    .addBoard(photo.id, preset.name, preset.items, preset.values);
