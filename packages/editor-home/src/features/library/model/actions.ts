import type { ColorLabel, Flag } from '@photo/doc';
import {
  expandPhotoStack,
  flagPhotos,
  labelPhotos,
  openWork,
  openWorks,
  ratePhotos,
  removeFromRecent,
  stackPhotos,
  translate,
  unstackPhotos,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { pickNone, useLibrary } from './library';
import type { ShownPhoto } from './shown';

/*
 * What is done to Home's photos: to those picked, or the one asked for.
 * The buttons, the menu and the keys all come here.
 */

/** The photos as they show now: what a range, the arrows and the keys go by. */
export const showing: { list: ShownPhoto[]; ids: string[] } = {
  list: [],
  ids: [],
};

/** The photo being opened, which says so. */
export const useOpening = create<{ id: string | null }>()(() => ({ id: null }));

/** Opens photos: one, or several together with the first of them shown. */
export async function openPicked(ids: readonly string[]) {
  if (!ids.length || useOpening.getState().id) return;
  // In the order they show, whichever was picked first.
  const all = showing.ids.filter((id) => ids.includes(id));
  useOpening.setState({ id: all[0] });
  try {
    if (all.length > 1) await openWorks(all);
    else await openWork(all[0]);
  } finally {
    useOpening.setState({ id: null });
  }
}

/** Says when the device didn't keep what was said of a photo. */
const kept = (change: Promise<unknown>) =>
  change.catch(() => {
    toast.add({
      type: 'error',
      title: translate('Couldn’t save your work'),
      description: translate('Try again.'),
    });
  });

export const ratePicked = (ids: readonly string[], rating: number) =>
  kept(ratePhotos(ids, rating));

export const flagPicked = (ids: readonly string[], flag: Flag | null) =>
  kept(flagPhotos(ids, flag));

/** Gives a label, or takes it off when all of them have it. */
export function labelPicked(ids: readonly string[], label: ColorLabel | null) {
  const of = new Set(ids);
  const have = showing.list.filter((photo) => of.has(photo.id));
  const same = have.length > 0 && have.every((p) => p.info.label === label);
  return kept(labelPhotos(ids, same ? null : label));
}

/** The stacks these photos are in. */
const stacksOf = (ids: readonly string[]) => [
  ...new Set(
    showing.list.flatMap((photo) =>
      photo.stack && ids.includes(photo.id) ? [photo.stack.id] : [],
    ),
  ),
];

/** Stacks photos, the first that shows on top. */
export const stackPicked = (ids: readonly string[]) =>
  kept(stackPhotos(showing.ids.filter((id) => ids.includes(id))));

export const unstackPicked = (ids: readonly string[]) =>
  kept(Promise.all(stacksOf(ids).map(unstackPhotos)));

/** Opens a closed stack, or closes an open one: every photo of it shows, or its top. */
export function expandPicked(ids: readonly string[]) {
  const all = new Set(stacksOf(ids));
  const open = showing.list.some(
    ({ stack }) => stack && all.has(stack.id) && stack.open,
  );
  return kept(Promise.all([...all].map((id) => expandPhotoStack(id, !open))));
}

/** Takes photos out of Recent; a notice brings them back. Every photo of a closed stack goes. */
export function removePicked(
  ids: readonly string[],
  stacks: readonly { id: string; works: readonly string[] }[],
) {
  const closed = new Set(
    showing.list.flatMap(({ id, stack }) =>
      stack && !stack.open && ids.includes(id) ? [stack.id] : [],
    ),
  );
  const all = new Set(ids);
  for (const stack of stacks) {
    if (closed.has(stack.id)) for (const id of stack.works) all.add(id);
  }
  removeFromRecent([...all]);
  if (ids.some((id) => useLibrary.getState().picked.has(id))) pickNone();
}
