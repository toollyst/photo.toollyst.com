import {
  type Edit,
  hasPlacedLayers,
  insertBeforeSizing,
  ownStep,
} from '@photo/doc';
import { type Photo, translate, usePhotoStore, usePicked } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

import { FRAMING_TOOL } from '../../../shared/lib/size-steps';
import { useBeginner } from '../../../shared/model/beginner';
import { pickOwnEdit } from './over';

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

/** Frames the photo round its subject, its bar open. One undo. */
export function addFraming(photoId: string): boolean {
  const before = usePhotoStore.getState().photos[photoId];
  if (!before) return false;
  const moves = framingMoves(before);
  if (!usePhotoStore.getState().edit(photoId, framingEdit)) return false;
  usePicked.getState().clear();
  useBeginner.getState().setSettings(false);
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
