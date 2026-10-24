import { cameraRawFlow, type RawSettings } from '@photo/doc';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Lightroom's Basic panel on a camera RAW: the photo developed again from
 * the camera data of the RAW file it was opened from (decoded once into an
 * asset that refers to the file, never a copy of it), by a Camera RAW step.
 */

/**
 * Develops a RAW photo with `settings` (what is left out stays): its Camera
 * RAW step's id, or why not (`not-raw`: the photo wasn't opened from a
 * camera RAW file this device can read again). One undo.
 */
export async function developRawPhoto(
  photoId: string,
  settings: RawSettings,
): Promise<FlowOutcome<string>> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await cameraRawFlow(photo, photoPorts(photoId), settings),
  );
  toldChanged(outcome);
  return outcome;
}
