import {
  answersKnown,
  computedPhoto,
  type FinishedOf,
  finishedOf,
  type Photo,
  usePhotoStore,
} from '../../../entities/photo';
import { closedPhoto } from './open-work';

/**
 * A photo's pixels to make something of, and what lets go of them: an open
 * one's as it is now, or a work's drawn apart, which stays closed. Throws,
 * saying why, when it can't be read.
 */
export async function finishedPhoto(
  id: string,
): Promise<{ photo: Photo; finished: FinishedOf; close: () => void }> {
  if (usePhotoStore.getState().photos[id]) {
    const { photo } = await computedPhoto(id);
    return { photo, finished: finishedOf(id), close: () => {} };
  }
  const found = await closedPhoto(id);
  if (!found) {
    throw new Error(
      'Its file isn’t where it was, or the disk isn’t connected.',
    );
  }
  const { photo, key, close } = found;
  return {
    photo,
    finished: {
      id,
      name: photo.name,
      key,
      document: photo,
      source: photo.source.blob,
      known: answersKnown(id, photo),
    },
    close,
  };
}
