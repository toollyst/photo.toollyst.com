import {
  type Edit,
  hasPlacedLayers,
  insertBeforeSizing,
  insertStep,
  isPhotoSideTool,
  ownStep,
  type Step,
} from '@photo/doc';
import { type Photo, translate, usePhotoStore, usePicked } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';

/*
 * What is done to the picture itself, under everything on it, that the Add
 * sheet has a tile for: the photo framed round its subject, its lens
 * corrected. The photo has one of each, so the tile is also the way back to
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
): Edit<string> | null {
  const own = ownStep(photo, toolId);
  if (own) return pickOwnEdit(photo, own);
  return isPhotoSideTool(toolId)
    ? insertStep(
        { ...photo, selection: { kind: 'output' } },
        { toolId, index: 0, others },
      )
    : insertBeforeSizing(photo, toolId, others);
}

/**
 * Whether it now leaves what is on the photo in another place of it: the
 * picture moves under the layers, where only the worker knows.
 */
export const ownPictureMoves = (photo: Photo, toolId: string): boolean =>
  !ownStep(photo, toolId)?.enabled &&
  !isPhotoSideTool(toolId) &&
  hasPlacedLayers(photo);

/** Adds the photo's own step of a kind, or picks it. One undo. */
export function addOwnPicture(photoId: string, toolId: string): boolean {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return false;
  const moves = ownPictureMoves(before, toolId);
  const edited = usePhotoStore
    .getState()
    .edit(photoId, (photo, others) => ownPictureEdit(photo, toolId, others));
  if (!edited) return false;
  usePicked.getState().clear();
  if (moves) {
    toast.add({
      type: 'info',
      title: translate('What is on the photo may have moved'),
      description: translate(
        'The frame moves the photo under it. To keep things in place, undo, add the frame first, then the rest.',
      ),
      timeout: 10_000,
    });
  }
  return true;
}
