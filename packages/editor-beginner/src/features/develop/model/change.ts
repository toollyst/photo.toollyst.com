import {
  developRawEdit,
  heldOwn,
  ownValue,
  RAW_TOOL,
  rawStep,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { sameData } from '@photo/engine';

import { triedHeld } from '../../../shared/model/held';
import { setOwn } from '../../../shared/model/own-values';
import { type DevelopRow, startOf, startsOf } from '../lib/groups';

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
