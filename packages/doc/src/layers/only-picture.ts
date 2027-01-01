import type { StepJob } from '@photo/engine';

import type { PhotoDocument, Step } from '../document';
import { jobsOf } from '../jobs';
import { ownSettings } from '../photo/own';
import { BOARD_TOOL, isStepOn, stepZone } from '../read';
import { drawsOnTop } from '../retouch/bake';
import { showOnly } from './layer-list';

/**
 * The photo with only layers `ids` on it, to look at. `document`: they over
 * the photo with its own settings. `alone`: they by themselves, for a clear
 * picture of its size; null when none of them draws, only corrects what is
 * under it.
 */
export function onlyPicture(
  photo: PhotoDocument,
  ids: readonly string[],
): {
  document: Pick<PhotoDocument, 'steps' | 'groups'>;
  alone: StepJob[] | null;
} {
  const only = showOnly(photo, ids);
  const own = new Map(
    ownSettings(photo).steps.map(({ id, enabled }) => [id, enabled]),
  );
  const steps = (only?.steps ?? photo.steps).map((step): Step => {
    const enabled = own.get(step.id) ?? step.enabled;
    return enabled === step.enabled ? step : { ...step, enabled };
  });
  const document = { steps, groups: only?.groups ?? photo.groups };
  const over = steps.map(
    (step) => stepZone(step) === 'layer' && !own.has(step.id),
  );
  const draws = steps.some(
    (step, index) =>
      over[index] &&
      isStepOn(document, step) &&
      // A layer that holds a correction alone draws nothing either.
      step.toolId !== BOARD_TOOL &&
      drawsOnTop(step),
  );
  return {
    document,
    alone: draws
      ? jobsOf({ ...document, layout: photo.layout }).filter(
          (_, index) => over[index],
        )
      : null,
  };
}
