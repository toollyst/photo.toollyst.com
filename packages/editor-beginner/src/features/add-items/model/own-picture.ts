import {
  type Edit,
  insertBeforeSizing,
  insertStep,
  isPhotoSideTool,
  ownStep,
  type Step,
} from '@photo/doc';
import { type Photo, usePhotoStore, usePicked } from '@photo/editor';
import type { FormValues } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

/*
 * What is done to the picture itself, under everything on it, that the Add
 * sheet has a tile for: the photo framed round its subject, trimmed or
 * squeezed, its lens corrected. The photo has one of each, so the tile is also the way back to
 * it.
 */

/** The photo's own step, selected, and shown again if it was hidden. */
const pickOwnEdit = (photo: Photo, own: Step): Edit<string> => ({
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
 * The photo's own step of a kind, picked (and shown) when it has one; else
 * added: a lens under everything, any other before its image size, so the
 * size set stays the finished one.
 */
export function ownPictureEdit(
  photo: Photo,
  toolId: string,
  others: string[],
  /** What a new one starts with here, where that isn't its default. */
  values?: FormValues,
): Edit<string> | null {
  const own = ownStep(photo, toolId);
  if (own) return pickOwnEdit(photo, own);
  return isPhotoSideTool(toolId)
    ? insertStep(
        { ...photo, selection: { kind: 'output' } },
        { toolId, index: 0, values, others },
      )
    : insertBeforeSizing(photo, toolId, others, values);
}

/** Adds the photo's own step of a kind, or picks it. One undo. */
export function addOwnPicture(
  photoId: string,
  toolId: string,
  values?: FormValues,
): boolean {
  const edited = usePhotoStore
    .getState()
    .edit(photoId, (photo, others) =>
      ownPictureEdit(photo, toolId, others, values),
    );
  if (!edited) return false;
  usePicked.getState().clear();
  return true;
}
