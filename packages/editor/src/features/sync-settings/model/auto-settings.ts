import {
  type AutoPart,
  type AutoValues,
  autoSettingsFlow,
  isFlowProblem,
} from '@photo/doc';

import {
  commitFlow,
  photoPorts,
  toldChanged,
  usePhotoStore,
} from '../../../entities/photo';

/*
 * Lightroom's Auto, on one photo or several (as Auto synced: each measured
 * on its own picture, doc's `autoSettingsFlow`): white balance and tone set
 * on the photo's own Adjust and Tone. Each photo is its own undo. No screen
 * offers it yet.
 */

/** What Auto did to a photo. */
export type AutoResult = {
  photoId: string;
  values: AutoValues;
  /** False when it was set so already, or changed meanwhile. */
  changed: boolean;
};

/**
 * Auto for `parts` (both when none) on each of `photoIds`, one after
 * another. Photos that show nothing are left out.
 */
export async function autoPhotoSettings(
  photoIds: readonly string[],
  parts?: readonly AutoPart[],
): Promise<AutoResult[]> {
  const results: AutoResult[] = [];
  // Said once, however many changed while they were measured.
  let told = false;
  for (const id of new Set(photoIds)) {
    const photo = usePhotoStore.getState().photos[id];
    if (!photo) continue;
    const flow = await autoSettingsFlow(photo, photoPorts(id), parts);
    if (isFlowProblem(flow)) continue;
    const outcome = commitFlow(id, flow);
    if (!told) told = toldChanged(outcome);
    results.push({ photoId: id, values: flow.values, changed: outcome.done });
  }
  return results;
}
