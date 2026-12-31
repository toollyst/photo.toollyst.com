import {
  type Edit,
  groupChain,
  groupSpan,
  insertStep,
  ownStep,
  type PhotoDocument,
  type Step,
  stepZone,
} from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import type { FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { onPhotoIndex, PHOTO_LAYERS } from '../../../shared/lib/photo-layers';
import { useBeginner } from '../../../shared/model/stage/beginner';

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
  if (selection.kind === 'source') return onPhotoIndex(photo);
  if (selection.kind === 'group') {
    return overOutermost(photo, selection.groupId) ?? steps.length;
  }
  if (selection.kind === 'output') return steps.length;
  const index = steps.findIndex((step) => step.id === selection.stepId);
  if (index < 0) return steps.length;
  // A crop, a turn, Camera RAW: the photo's own, under every adjustment.
  if (stepZone(steps[index]) === 'canvas') return onPhotoIndex(photo);
  return overOutermost(photo, steps[index].groupId) ?? index + 1;
}

/**
 * Adds an adjustment or effect right over the selection. Nothing counts as
 * selected while it goes in, so it neither joins a layer nor makes one.
 */
export const addOverEdit = (
  photo: Photo,
  choice: { toolId: string; values?: FormValues },
  others: string[],
): Edit<string> | null =>
  insertStep(
    { ...photo, selection: { kind: 'output' } },
    { ...choice, index: overIndex(photo), others },
  );

/** The photo's own step, selected, and shown again if it was hidden. */
export const pickOwnEdit = (photo: Photo, own: Step): Edit<string> => ({
  label: `Show ${getTool(own.toolId)?.name ?? own.toolId}`,
  steps: own.enabled
    ? photo.steps
    : photo.steps.map((step) =>
        step.id === own.id ? { ...step, enabled: true } : step,
      ),
  selection: { kind: 'step', stepId: own.id },
  result: own.id,
});

/**
 * The layers whose bar is the photo's: their own values open in All
 * settings, and there is one of each (Adjust changes the first).
 */
const PHOTO_BAR: readonly string[] = [
  PHOTO_LAYERS.adjust,
  PHOTO_LAYERS.tone,
  PHOTO_LAYERS.vignette,
];

/**
 * Lays an adjustment or effect over the selection, picks it alone, and
 * leaves its values in reach. One undo. Whether it is there.
 */
export function addOver(
  photoId: string,
  choice: { toolId: string; values?: FormValues },
): boolean {
  const byPhoto = PHOTO_BAR.includes(choice.toolId);
  const added = usePhotoStore.getState().edit(photoId, (photo, others) => {
    const own = byPhoto ? ownStep(photo, choice.toolId) : undefined;
    return own ? pickOwnEdit(photo, own) : addOverEdit(photo, choice, others);
  });
  if (!added) return false;
  usePicked.getState().clear();
  useBeginner.getState().setSettings(byPhoto);
  return true;
}
