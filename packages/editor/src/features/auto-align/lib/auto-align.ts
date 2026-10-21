import { autoAlignFlow } from '@photo/doc';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';

/**
 * Photoshop's Edit › Auto-Align Layers: `ids` (images, Pixels, layers)
 * of one scene moved and bent onto `reference` (the bottom one when not
 * given) by what they show. One undo; the ids moved.
 */
export async function autoAlignLayers(
  photoId: string,
  ids: readonly string[],
  reference?: string,
): Promise<FlowOutcome<string[]>> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'changed' } };
  return commitFlow(
    photoId,
    await autoAlignFlow(photo, ids, photoPorts(photoId), { reference }),
  );
}
