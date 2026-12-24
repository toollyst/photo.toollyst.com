import { bringsLight, layerKindOf } from '@photo/engine';

import type { PhotoDocument, Step } from './document';
import { isStepOn } from './read';

/*
 * Light brighter than white in a photo's layers: one with a layer that
 * brings some in is an HDR photo, as one opened from a file that has some
 * is. Pixels made of such a photo (merged, rasterized, stamped, copied)
 * hold that light too and say so, so the photo still is one once the merge
 * they were made of is gone; undo takes both back together.
 */

const brings = (step: Step) => {
  const kind = layerKindOf(step.toolId);
  return !!kind && bringsLight({ kind, props: step.values });
};

/** Whether a layer that shows brings light past white into the photo. */
export const bringsLightIn = (
  photo: Pick<PhotoDocument, 'steps' | 'groups'>,
): boolean => photo.steps.some((step) => brings(step) && isStepOn(photo, step));

/** `steps` with the Pixels layers drawing `assets` marked as holding light past white. */
export const withLightPixels = (
  steps: Step[],
  assets: ReadonlySet<string>,
): Step[] =>
  assets.size
    ? steps.map((step) =>
        layerKindOf(step.toolId) === 'bitmap' &&
        assets.has(step.values.asset as string)
          ? { ...step, values: { ...step.values, hdr: true } }
          : step,
      )
    : steps;

/** The document after an edit, the pixels it made of a photo with light past white marked as holding it. */
export function withBakedLight(
  before: PhotoDocument,
  after: PhotoDocument,
): PhotoDocument {
  if (after.steps === before.steps || !bringsLightIn(before)) return after;
  const had = new Set(before.steps.map(({ id }) => id));
  let changed = false;
  const steps = after.steps.map((step) => {
    if (
      layerKindOf(step.toolId) !== 'bitmap' ||
      had.has(step.id) ||
      step.values.hdr === true
    ) {
      return step;
    }
    changed = true;
    return { ...step, values: { ...step.values, hdr: true } };
  });
  return changed ? { ...after, steps } : after;
}
