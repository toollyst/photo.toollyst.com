import { autoAlignFlow, autoBlendFlow } from '@photo/doc';
import type { AutoBlendMethod } from '@photo/engine';

import {
  commitFlow,
  type FlowOutcome,
  photoPorts,
  toldChanged,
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
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await autoAlignFlow(photo, ids, photoPorts(photoId), { reference }),
  );
  toldChanged(outcome);
  return outcome;
}

/**
 * Photoshop's Edit › Auto-Blend Layers: `ids` each given a pixel mask so
 * a focus stack (`stack`) shows each part from the layer sharpest there
 * and a panorama (`panorama`) from the one it is furthest inside. One
 * undo; their ids.
 */
export async function autoBlendLayers(
  photoId: string,
  ids: readonly string[],
  method: AutoBlendMethod = 'panorama',
): Promise<FlowOutcome<string[]>> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, problem: { problem: 'nothing' } };
  const outcome = commitFlow(
    photoId,
    await autoBlendFlow(photo, ids, photoPorts(photoId), { method }),
  );
  toldChanged(outcome);
  return outcome;
}
