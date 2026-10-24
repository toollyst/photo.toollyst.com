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
} from '../../../entities/photo';

/*
 * Match Total Exposures, as Lightroom's: other open photos' exposure set so
 * each comes out as bright as the one chosen, measured on what their own
 * settings show (doc's `matchExposureFlow`). Each photo is its own undo. No
 * screen offers it yet.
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
 * that show nothing are left out.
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
    const photo = usePhotoStore.getState().photos[id];
    if (id === fromId || !photo) continue;
    const flow = await matchExposureFlow(photo, light, photoPorts(id));
    if (isFlowProblem(flow)) continue;
    const outcome = commitFlow(id, flow);
    if (!told) told = toldChanged(outcome);
    matches.push({ photoId: id, ...flow.matched, changed: outcome.done });
  }
  return matches;
}
