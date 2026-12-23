import { resetStepValues } from '@photo/doc';
import { fieldSpec, layerKindOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  freeWhereItWas,
  layerFrame,
  usePhotoStore,
} from '../../../entities/photo';
import { revealedGroups } from '../lib/shown';
import { setGroupsOpen } from './folds';

/** The photo and the step as they are now, not as a control last drew them. */
function now(photoId: string, stepId: string) {
  const photo = usePhotoStore.getState().photos[photoId];
  const step = photo?.steps.find((each) => each.id === stepId);
  return photo && step ? { photo, step } : null;
}

/**
 * Sets one setting of a step from its control. Settings an option brings
 * out never stay in a folded group: it opens.
 */
export function changeSetting(
  photoId: string,
  stepId: string,
  key: string,
  value: unknown,
) {
  const at = now(photoId, stepId);
  const tool = at && getTool(at.step.toolId);
  if (!at || !tool) return;
  const values = freeWhereItWas(
    at.step,
    { ...at.step.values, [key]: value },
    layerFrame(at.photo),
  );
  if (['select', 'boolean'].includes(fieldSpec(tool, key).type)) {
    setGroupsOpen(
      layerKindOf(tool.id) ?? '',
      revealedGroups(tool, at.step.values, values),
      true,
    );
  }
  usePhotoStore.getState().updateStepValues(photoId, stepId, values);
}

/** Puts settings of a step back to its defaults, one undo of its own. */
export function resetSettings(
  photoId: string,
  stepId: string,
  what: Parameters<typeof resetStepValues>[2],
) {
  usePhotoStore
    .getState()
    .edit(photoId, (photo) =>
      resetStepValues(photo, stepId, what, layerFrame(photo)),
    );
}
