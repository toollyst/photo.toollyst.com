import {
  type NotOnlyBelow,
  type OnlyBelow,
  type OnlyBelowHow,
  onlyBelow,
  setOnlyBelow,
} from '@photo/doc';
import { msg, type Photo, type Translate, usePhotoStore } from '@photo/editor';

/*
 * A layer for the one under it only: a correction put on that layer, a
 * thing kept inside its shape. One undo each way.
 */

/** Why it can't be. */
export const WHY: Record<NotOnlyBelow, string> = {
  correction: msg('The layer under it is a correction, not a thing.'),
  several: msg('The layer under it holds several things.'),
  through: msg('The layer under it passes through to what is under that.'),
  moved: msg('The layer under it is bent or placed as one picture.'),
  locked: msg('The layer is locked.'),
  masked: msg('It has a mask of its own. Remove that to go by brightness.'),
};

/** What its switch says. */
export const onlyWords = ({ how, name }: OnlyBelow, t: Translate): string =>
  how === 'correct'
    ? t('Only on “{name}”', { name: t(name) })
    : t('Only inside “{name}”', { name: t(name) });

export function switchOnly(photoId: string, id: string, how: OnlyBelowHow) {
  usePhotoStore
    .getState()
    .edit(photoId, (photo) => setOnlyBelow(photo, id, how));
}

/** What there is to switch of a layer; null: nothing. */
export const onlyOf = (photo: Photo, id: string): OnlyBelow | null =>
  onlyBelow(photo, id);
