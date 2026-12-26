import {
  type AreaChange,
  changePick,
  clearArea,
  type Edit,
  invertArea,
  nudgeArea,
  type Prepared,
  retakeFlow,
  selectArea as selectShape,
} from '@photo/doc';
import type { Area, AreaShape, ObjectTake, SelectionMask } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  layerFrame,
  type Photo,
  photoPorts,
  usePhotoStore,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { backOf, keepBack } from '../../../shared/tools';
import { maskHeld } from './mask-hold';
import { type By, notePush, pushOf } from './pushed';

/*
 * What a hand does to the selection: a shape drawn on the photo, all but
 * it, a push. What a hand draws and leaves nothing of (a shape taken from
 * itself, one off the photo) is no selection: once its mask tells, it is
 * let go and said, as one undo with what was drawn. An agent's own is left
 * as it is.
 */

const photoOf = (photoId: string): Photo | undefined =>
  usePhotoStore.getState().photos[photoId];

/** Counts what a hand did, for undos of their own. */
let handsSoFar = 0;

/** What a hand made last on each photo, until its mask tells whether anything is in it. */
const drawn = new Map<string, { area: Area; key: string; had: boolean }>();

/** Makes an edit of the selection by hand, one undo of its own; the undo's key, or null when nothing changed. */
function byHand(
  photoId: string,
  make: (photo: Photo, others: string[]) => Edit<unknown> | null,
): string | null {
  // A mask is what is changed: the selection waits as it is.
  if (maskHeld(photoId)) return null;
  const before = photoOf(photoId)?.area;
  handsSoFar += 1;
  const own = `area:hand:${handsSoFar}`;
  usePhotoStore.getState().edit(photoId, (photo, others) => {
    const edit = make(photo, others);
    return edit && { ...edit, key: own, mergeAnyTime: true };
  });
  const area = photoOf(photoId)?.area;
  if (!area || area === before) return null;
  // In a drag it is the drag's.
  const key = usePhotoStore.getState().undoStack[photoId]?.at(-1)?.key ?? own;
  drawn.set(photoId, { area, key, had: !!before });
  return key;
}

/** Selects a shape drawn on the photo, in place of the selection or combined with it. */
export const selectByHand = (
  photoId: string,
  shape: AreaShape,
  change: AreaChange,
): string | null =>
  byHand(photoId, (photo) => selectShape(photo, shape, change));

/** Selects what was found in the photo (`pickFlow`), as a shape drawn is. */
export const pickByHand = (
  photoId: string,
  make: Prepared<unknown>['make'],
): string | null => byHand(photoId, make);

/**
 * Changes values of what was selected last (`changePick`): it alone, where
 * it is. `press` names a drag of one: all of it is one undo. The undo's
 * key, or null when nothing changed.
 */
export function changeByHand(
  photoId: string,
  values: Record<string, unknown>,
  press?: string,
): string | null {
  if (maskHeld(photoId)) return null;
  const before = photoOf(photoId)?.area;
  usePhotoStore.getState().edit(photoId, (photo) => {
    const edit = changePick(photo, values);
    return (
      edit &&
      (press ? { ...edit, key: `area:${press}`, mergeAnyTime: true } : edit)
    );
  });
  if (photoOf(photoId)?.area === before) return null;
  return usePhotoStore.getState().undoStack[photoId]?.at(-1)?.key ?? null;
}

/** Takes a part of the thing pressed on last, all of it, or between (`retakeFlow`). */
export async function retakePicked(photoId: string, take: ObjectTake) {
  const photo = photoOf(photoId);
  if (!photo || maskHeld(photoId)) return;
  const made = await retakeFlow(photo, take, photoPorts(photoId));
  if ('problem' in made) return;
  usePhotoStore.getState().edit(photoId, made.make);
}

/** Selects all but what is selected. */
export const invertByHand = (photoId: string): boolean =>
  byHand(photoId, invertArea) !== null;

/** The mask of what is selected came: a hand's with nothing in it, by half or more, is let go. */
export function settleDrawn(photoId: string, area: Area, mask: SelectionMask) {
  const made = drawn.get(photoId);
  if (!made) return;
  const store = usePhotoStore.getState();
  const last = store.undoStack[photoId]?.at(-1);
  // Something else came meanwhile: it is not for this to undo.
  if (photoOf(photoId)?.area !== made.area || last?.key !== made.key) {
    drawn.delete(photoId);
    return;
  }
  if (area !== made.area) return;
  drawn.delete(photoId);
  if (mask.bounds) return;
  if (made.had) {
    store.edit(photoId, (photo) => {
      const edit = clearArea(photo);
      return edit && { ...edit, key: made.key, mergeAnyTime: true };
    });
  } else {
    // Nothing before it either: an undo of it would do nothing. The points
    // it was closed from are still given back.
    const back = backOf(photoId);
    store.forgetEdit(photoId, made.key);
    if (back?.key === made.key) keepBack(photoId, { ...back, key: null });
  }
  toast.add({
    type: 'info',
    title: translate('Nothing is selected'),
    description: translate('No pixel is in it by half or more.'),
  });
}

/**
 * Pushes the selection's edge by whole pixels of the picture, not what is in
 * it. One push after another is one undo (an arrow key held); `alone`: this
 * one is its own.
 */
export function pushSelection(
  photoId: string,
  by: By,
  { alone = false }: { alone?: boolean } = {},
) {
  const photo = photoOf(photoId);
  if (!photo?.area || maskHeld(photoId) || (!by.x && !by.y)) return;
  const at = pushOf(photo.area);
  const to = { x: at.by.x + by.x, y: at.by.y + by.y };
  if (alone) handsSoFar += 1;
  const key = alone ? `area:push:${handsSoFar}` : undefined;
  usePhotoStore.getState().edit(photoId, (now) => {
    const edit = nudgeArea(now, at.from, to, layerFrame(photo));
    if (edit?.area) notePush(edit.area, at.from, to);
    return edit && { ...edit, ...(key ? { key } : {}) };
  });
}
