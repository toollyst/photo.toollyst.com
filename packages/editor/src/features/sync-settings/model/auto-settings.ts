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
  withCameraData,
} from '../../../entities/photo';
import { tellHeld } from './held';

/*
 * Lightroom's Auto, on one photo or several (as Auto synced: each measured
 * on its own picture, doc's `autoSettingsFlow`): white balance and tone set
 * where the photo's own values are. Each photo is its own undo.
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
 * another. Photos that show nothing, or whose layers are hidden or locked
 * (the person is told), are left out. Throws when a RAW can't be read.
 */
export async function autoPhotoSettings(
  photoIds: readonly string[],
  parts?: readonly AutoPart[],
): Promise<AutoResult[]> {
  const results: AutoResult[] = [];
  // Said once, however many changed while they were measured.
  let told = false;
  for (const id of new Set(photoIds)) {
    await withCameraData(id, async () => {
      const photo = usePhotoStore.getState().photos[id];
      if (!photo) return;
      const flow = await autoSettingsFlow(photo, photoPorts(id), parts);
      if (isFlowProblem(flow)) {
        if (flow.problem === 'held') told = told || tellHeld();
        return;
      }
      const outcome = commitFlow(id, flow);
      told = told || toldChanged(outcome);
      results.push({ photoId: id, values: flow.values, changed: outcome.done });
    });
  }
  return results;
}
