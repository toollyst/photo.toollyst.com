import {
  type Edit,
  groupChain,
  groupSpan,
  insertStep,
  isOwnTool,
  LUT_TOOL,
  ownEnd,
  ownPlace,
  ownStepsOf,
  type PhotoDocument,
  stepZone,
} from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import type { FormValues } from '@photo/engine';

import type { LutFor } from '../../../shared/model/lut-pick';

/*
 * Where an adjustment or an effect from the Add sheet goes: right over what
 * is selected, on no layer, so it changes everything under it.
 */

/**
 * The index right over the outermost layer or group the step or group is
 * in: past the end of a layer in a layer is still on the outer one.
 */
function overOutermost(
  photo: PhotoDocument,
  groupId: string | undefined,
): number | null {
  const outermost = groupChain(photo.groups, groupId).at(-1);
  const span = outermost ? groupSpan(photo, outermost) : null;
  return span && span.end + 1;
}

/** The index an adjustment goes at, by what is selected. */
export function overIndex(photo: Photo): number {
  const { selection, steps } = photo;
  if (selection.kind === 'source') return ownEnd(photo);
  if (selection.kind === 'group') {
    return overOutermost(photo, selection.groupId) ?? steps.length;
  }
  if (selection.kind === 'output') return steps.length;
  const index = steps.findIndex((step) => step.id === selection.stepId);
  if (index < 0) return steps.length;
  // A crop, a turn, Camera RAW: the photo's own, under every adjustment.
  if (stepZone(steps[index]) === 'canvas') return ownEnd(photo);
  return overOutermost(photo, steps[index].groupId) ?? index + 1;
}

/** Whether what is selected was laid over the photo: not the photo, nor one of its own settings. */
function onLaid(photo: Photo): boolean {
  const { selection } = photo;
  if (selection.kind === 'group') return true;
  if (selection.kind !== 'step') return false;
  const step = photo.steps.find(({ id }) => id === selection.stepId);
  if (!step || stepZone(step) === 'canvas') return false;
  return (
    !isOwnTool(step.toolId) || !ownStepsOf(photo, step.toolId).includes(step)
  );
}

/**
 * The index an adjustment goes at: over the selection, but the photo's
 * first of its own settings goes where the develop panel puts it
 * (`ownPlace`, an agent's too).
 */
function indexOf(
  photo: Photo,
  { toolId, values }: { toolId: string; values?: FormValues },
): number {
  const over = overIndex(photo);
  const own = over <= ownEnd(photo) && !onLaid(photo);
  return (own ? ownPlace(photo, toolId, values) : null) ?? over;
}

/**
 * What a LUT picked from the sheet goes on: the photo itself, when it has
 * none of its own or there is no photo under its layers (`blank`); else
 * right over what is selected.
 */
export function lutTarget(photo: Photo, blank: boolean): LutFor {
  const over = overIndex(photo);
  const bottom = over <= ownEnd(photo) && !onLaid(photo);
  return bottom && (blank || ownPlace(photo, LUT_TOOL) !== null)
    ? { kind: 'whole' }
    : {
        kind: 'new',
        placeOf: (now) => ({ index: overIndex(now), laid: true }),
      };
}

/**
 * Adds an adjustment or effect right over the selection, however many of
 * its kind there are. Nothing counts as selected while it goes in, so it
 * neither joins a layer nor makes one.
 */
export const addOverEdit = (
  photo: Photo,
  choice: { toolId: string; values?: FormValues },
  others: string[],
): Edit<string> | null =>
  insertStep(
    { ...photo, selection: { kind: 'output' } },
    { ...choice, index: indexOf(photo, choice), others },
  );

/**
 * Lays an adjustment or effect over the selection and picks it alone. One
 * undo. Whether it is there.
 */
export function addOver(
  photoId: string,
  choice: { toolId: string; values?: FormValues },
): boolean {
  const added = usePhotoStore
    .getState()
    .edit(photoId, (photo, others) => addOverEdit(photo, choice, others));
  if (!added) return false;
  usePicked.getState().clear();
  return true;
}
