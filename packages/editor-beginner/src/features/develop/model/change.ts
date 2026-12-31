import {
  developRawEdit,
  heldOwn,
  ownStep,
  ownValue,
  RAW_TOOL,
  type Reset,
  rawStep,
} from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import { sameData } from '@photo/engine';
import { setOwn } from '../../../shared/model/own-values';
import { triedHeld } from '../../../shared/model/tools/held';
import { type DevelopRow, startOf, startsOf, startValues } from '../lib/groups';
import { takenLens } from '../lib/seen-lens';

/** What a value's reset puts back; null while there is no telling (the photo is gone). */
export function resetOf(photoId: string, row: DevelopRow): Reset | null {
  if (!row.asSeen) return { values: startValues([row]) };
  const { toolId, key } = row;
  const photo = usePhotoStore.getState().photos[photoId];
  const own = photo && ownStep(photo, toolId);
  const taken = own && takenLens(photo, own.values, key, startOf(row));
  return taken
    ? {
        values: Object.entries(taken).map(([key, value]) => ({
          toolId,
          key,
          value,
        })),
      }
    : null;
}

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
