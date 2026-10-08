import { type Bake, bakeFlow } from '@photo/engine-director';

import { usePhotoStore } from '../model/store';
import { commitFlow, photoPorts } from './ports';

/** How a bake of a photo went. */
export type BakeOutcome =
  /** Done: the new Pixels step's id. */
  | { done: true; stepId: string }
  /** Not done: it can't be (an adjustment, nothing under it), nothing was drawn, or the layers changed meanwhile. */
  | { done: false; reason: 'cannot' | 'empty' | 'changed' };

/**
 * Merges, rasterizes or stamps layers of a photo as it is now (⌘E, ⌥⇧⌘E):
 * computes the photo, draws the pixels, then commits one undoable edit.
 */
export async function bakePhoto(
  photoId: string,
  bake: Bake,
): Promise<BakeOutcome> {
  const photo = usePhotoStore.getState().photos[photoId];
  if (!photo) return { done: false, reason: 'cannot' };
  const outcome = commitFlow(
    photoId,
    await bakeFlow(photo, bake, photoPorts(photoId)),
  );
  if (outcome.done) return { done: true, stepId: outcome.result };
  const { problem } = outcome.problem;
  return {
    done: false,
    reason: problem === 'empty' || problem === 'changed' ? problem : 'cannot',
  };
}
