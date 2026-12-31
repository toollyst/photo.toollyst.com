import {
  editStepProps,
  heldOwn,
  type OwnValue,
  ownStep,
  ownValue,
  resetOwnValues,
  setToolProp,
  startOver,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { defaultValues, sameData } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { triedHeld } from './tools/held';

/** Values where a new layer of a kind starts here, those its own defaults aren't. */
export type Starts = Readonly<Record<string, unknown>>;
export const NO_STARTS: Starts = {};

export type SetOptions = {
  /** They are under the hand: the next are about to come. */
  dragging?: boolean;
};

/** Where a value of a layer kind starts here. */
export const startingAt = (toolId: string, key: string, starts: Starts) => {
  if (key in starts) return starts[key];
  const tool = getTool(toolId);
  return tool && defaultValues(tool)[key];
};

/**
 * Sets values of the photo's own layer of a kind, together one edit, the
 * layer added by the first of them; a drag of one is one undo. Nothing
 * while the layer is hidden or locked, or where they are so already (a
 * number's box that was only passed through). `dragging`: several that are
 * dragged together (a wheel's hue and saturation) are drawn as one is, a
 * preview at each move; else several are set once, like Auto's.
 */
export function setOwn(
  photoId: string,
  toolId: string,
  values: Readonly<Record<string, unknown>>,
  {
    starts = NO_STARTS,
    dragging = false,
  }: SetOptions & { starts?: Starts } = {},
) {
  const entries = Object.entries(values);
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    const now = (key: string) =>
      ownValue(photo, toolId, key) ?? startingAt(toolId, key, starts);
    if (entries.every(([key, value]) => sameData(now(key), value))) return null;
    if (heldOwn(photo, [toolId]).length) {
      triedHeld();
      return null;
    }
    const step = ownStep(photo, toolId);
    if (step && entries.length > 1) {
      const edit = editStepProps(
        photo,
        step.id,
        entries.map(([key, value]) => [`layer.${key}`, value]),
      );
      return (
        edit && {
          ...edit,
          result: step.id,
          ...(dragging ? {} : { key: undefined, live: false }),
        }
      );
    }
    const [[key, value]] = entries;
    return setToolProp(photo, {
      toolId,
      path: `layer.${key}`,
      value,
      values: { ...starts, ...values },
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
