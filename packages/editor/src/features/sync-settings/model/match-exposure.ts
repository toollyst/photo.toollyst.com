import {
  isFlowProblem,
  type MatchedExposure,
  matchExposureFlow,
  photoLight,
} from '@photo/doc';

import {
  commitFlow,
  photoPorts,
  toldChanged,
  usePhotoStore,
  withCameraData,
} from '../../../entities/photo';
import { tellHeld } from './held';

/*
 * Match Total Exposures, as Lightroom's: other open photos' exposure set so
 * each comes out as bright as the one chosen, measured on what their own
 * settings show (doc's `matchExposureFlow`). Each photo is its own undo.
 */

/** What matching did to a photo. */
export type ExposureMatch = MatchedExposure & {
  photoId: string;
  /** False when it was as bright already, or changed meanwhile. */
  changed: boolean;
};

/**
 * Sets the exposure of `toIds` so each is as bright as `fromId`, one after
 * another. What each got; empty when the reference shows nothing. Photos
 * that show nothing, or whose exposure is hidden or locked (the person is
 * told), are left out. RAWs are read one by one, each as it is measured.
 */
export async function matchTotalExposures(
  fromId: string,
  toIds: readonly string[],
): Promise<ExposureMatch[]> {
  const reference = usePhotoStore.getState().photos[fromId];
  if (!reference) return [];
  const light = await photoLight(reference, photoPorts(fromId));
  if (light === null) return [];
  const matches: ExposureMatch[] = [];
  // Said once, however many changed while they were measured.
  let told = false;
  for (const id of new Set(toIds)) {
    if (id === fromId) continue;
    await withCameraData(id, async () => {
      const photo = usePhotoStore.getState().photos[id];
      if (!photo) return;
      const flow = await matchExposureFlow(photo, light, photoPorts(id));
      if (isFlowProblem(flow)) {
        if (flow.problem === 'held') told = told || tellHeld();
        return;
      }
      const outcome = commitFlow(id, flow);
      told = told || toldChanged(outcome);
      matches.push({ photoId: id, ...flow.matched, changed: outcome.done });
    });
  }
  return matches;
}
