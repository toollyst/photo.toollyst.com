import {
  decontaminateColors,
  featureTargets,
  maskedStepOf,
  maskIdOf,
  type PhotoDocument,
} from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';

/*
 * The old background's color a layer's mask loses along its edge, once the
 * mask is made: Decontaminate Colors of the layer selected.
 */

/** How much of it the selected layer loses, 0–100; null when nothing cuts it out. */
export function layerFringe(photo: PhotoDocument): number | null {
  const { layer } = featureTargets(photo);
  const step = layer ? maskedStepOf(photo, layer) : null;
  return step && (Number(step.values.maskDecontaminate) || 0);
}

/** Sets it. `press` names a drag: all of it is one undo. */
export const setLayerFringe = (
  photoId: string,
  amount: number,
  press?: string,
) =>
  usePhotoStore.getState().edit(photoId, (photo) => {
    const { layer } = featureTargets(photo);
    const id = layer ? maskIdOf(photo, layer) : null;
    const edit = id ? decontaminateColors(photo, id, amount) : null;
    return (
      edit &&
      (press
        ? { ...edit, key: `fringe:${press}`, mergeAnyTime: true, live: true }
        : edit)
    );
  }) !== undefined;
