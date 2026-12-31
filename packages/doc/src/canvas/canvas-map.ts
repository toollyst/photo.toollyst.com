import {
  canvasMapOf,
  type Homography,
  isOnlySize,
  mapThrough,
  SAME_PLACE,
  type Size,
} from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { isStepOn } from '../read';
import { stepLayers } from '../step-layers';

export { mapThrough } from '@photo/engine';

/*
 * Where the canvas steps put the picture they are given (the engine's
 * `canvasMapOf`, one after another), so a place of one is known on the
 * other. Maps are 3 × 3, row by row.
 */

/**
 * Whether a step only makes the whole picture larger or smaller, so a
 * share of it is the same share after: an upscale, or a resize that
 * neither cuts nor pads.
 */
export const onlyScales = (step: Step) =>
  step.toolId === 'layer:upscale' ||
  (step.toolId === 'layer:resize' &&
    (stepLayers(step) ?? []).every(isOnlySize));

type Steps = Pick<PhotoDocument, 'steps' | 'groups'>;

/** What one canvas step does to a picture of `size`; null when only drawing it tells. */
function stepMap(
  step: Step,
  size: Size,
): { map: Homography; size: Size } | null {
  const [layer] = stepLayers(step) ?? [];
  return layer ? canvasMapOf(layer, size) : { map: SAME_PLACE, size };
}

/**
 * What canvas steps do to a picture of `size` they are put on, those that
 * are on, in order: the map of its pixels to the finished canvas's, and
 * how large that is. Null when one of them moves the picture where only
 * drawing tells (a border, a trim, a frame round the subject).
 */
export function canvasMap(
  photo: Steps,
  steps: readonly Step[],
  size: Size,
): { map: Homography; size: Size } | null {
  let all = { map: SAME_PLACE, size };
  for (const step of steps) {
    if (!isStepOn(photo, step)) continue;
    const next = stepMap(step, all.size);
    if (!next) return null;
    all = { map: mapThrough(next.map, all.map), size: next.size };
  }
  return all;
}
