import {
  developRawEdit,
  heldOwn,
  type OwnValue,
  RAW_TOOL,
  rawStep,
  resetOwnValues,
  setToolProp,
  startOver,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';

import { triedHeld } from '../../../shared/model/held';
import { type DevelopRow, startsOf } from '../lib/groups';

/**
 * Sets one of the photo's own values where it is: a drag of its slider is
 * one undo, the layer added by its first move (a RAW's on its camera data,
 * `linear`). Nothing while its layer is hidden or locked.
 */
export function setValue(
  photoId: string,
  { toolId, key }: DevelopRow,
  value: unknown,
  linear: string | null,
) {
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    if (heldOwn(photo, [toolId]).length) {
      triedHeld();
      return null;
    }
    if (toolId === RAW_TOOL) {
      const given = rawStep(photo)?.values.linear === linear ? null : linear;
      return developRawEdit(photo, given, { [key]: value });
    }
    return setToolProp(photo, {
      toolId,
      path: `layer.${key}`,
      value,
      values: startsOf(toolId),
      others,
    });
  });
}

/** Puts values back to their starts, one undo; `over`: all of them, their layers gone with them. */
export function putBack(
  photoId: string,
  values: readonly OwnValue[],
  { over = false } = {},
) {
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = (over ? startOver : resetOwnValues)(photo, values);
    if (!edit) return null;
    if (
      heldOwn(photo, [...new Set(values.map((each) => each.toolId))]).length
    ) {
      triedHeld();
      return null;
    }
    return edit;
  });
}
