import { sampleOnPhoto } from '@photo/engine-director';

import { usePhotoStore } from '../../../entities/photo';

/**
 * A sample's layers on one of the person's photos, in place of its own, as
 * one edit (one undo): like a recipe, with the crop cut again for that photo.
 * False when either photo is gone.
 */
export function putSampleOn(sampleId: string, photoId: string) {
  const store = usePhotoStore.getState();
  const sample = store.photos[sampleId];
  if (!sample || !store.photos[photoId]) return false;
  store.edit(photoId, () => sampleOnPhoto(sample, sample.name));
  return true;
}
