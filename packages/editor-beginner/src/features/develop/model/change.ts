import {
  developRawEdit,
  heldOwn,
  ownStep,
  ownValue,
  RAW_TOOL,
  rawStep,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { sameData } from '@photo/engine';

import { triedHeld } from '../../../shared/model/held';
import { setOwn } from '../../../shared/model/own-values';
import { type DevelopRow, startOf, startsOf } from '../lib/groups';
import { takenLens } from '../lib/seen-lens';

/**
 * Sets one of the photo's own values where it is: a drag of its slider is
 * one undo, the layer added by its first move (a RAW's on its camera data,
 * `linear`). Nothing while its layer is hidden or locked, or when it is
 * so already.
 */
export function setValue(
  photoId: string,
  row: DevelopRow,
  value: unknown,
  linear: string | null,
) {
  const { toolId, key } = row;
  if (row.asSeen) {
    const photo = usePhotoStore.getState().photos[photoId];
    const values = photo && (ownStep(photo, toolId)?.values ?? {});
    const taken = values && takenLens(photo, values, key, value);
    if (!taken || !Object.keys(taken).length) return;
    setOwn(photoId, toolId, taken, { starts: startsOf(toolId) });
    return;
  }
  if (toolId !== RAW_TOOL) {
    setOwn(photoId, toolId, { [key]: value }, { starts: startsOf(toolId) });
    return;
  }
  usePhotoStore.getState().edit(photoId, (photo) => {
    if (sameData(ownValue(photo, toolId, key) ?? startOf(row), value)) {
      return null;
    }
    if (heldOwn(photo, [toolId]).length) {
      triedHeld();
      return null;
    }
    const given = rawStep(photo)?.values.linear === linear ? null : linear;
    return developRawEdit(photo, given, { [key]: value });
  });
}
