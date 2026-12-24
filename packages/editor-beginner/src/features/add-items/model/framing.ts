import {
  type Edit,
  hasPlacedLayers,
  insertBeforeSizing,
  ownStep,
  type Step,
} from '@photo/doc';
import { type Photo, translate, usePhotoStore, usePicked } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import { toast } from '@photo/ui/components/toast';

import { FRAMING_TOOL } from '../../../shared/lib/size-steps';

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
 * The photo framed round its subject: before its image size, so the size
 * set stays the finished one. It has one: again, that one is picked (and
 * shown).
 */
export const framingEdit = (
  photo: Photo,
  others: string[],
): Edit<string> | null => {
  const own = ownStep(photo, FRAMING_TOOL);
  return own
    ? pickOwnEdit(photo, own)
    : insertBeforeSizing(photo, FRAMING_TOOL, others);
};

/**
 * Whether framing now leaves what is on the photo in another place of it:
 * the picture moves under the layers, where only the worker knows.
 */
export const framingMoves = (photo: Photo): boolean =>
  !ownStep(photo, FRAMING_TOOL)?.enabled && hasPlacedLayers(photo);

/** Frames the photo round its subject. One undo. */
export function addFraming(photoId: string): boolean {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return false;
  const moves = framingMoves(before);
  if (!usePhotoStore.getState().edit(photoId, framingEdit)) return false;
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
