import type { LayerChoice } from '@photo/tools';
import {
  insertionIndex,
  type Photo,
  usePhotoStore,
} from '@/src/entities/photo';

/** Adds a layer by hand after the selected step. Returns the new step's id. */
export const addLayer = (photo: Photo, choice: LayerChoice) =>
  usePhotoStore
    .getState()
    .insertStep(photo.id, choice.toolId, insertionIndex(photo), choice.values);
