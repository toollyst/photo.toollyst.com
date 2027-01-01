import {
  copyInRecent,
  expandPhotoStack,
  openWork,
  openWorks,
  removeFromRecent,
  stackPhotos,
  translate,
  unstackPhotos,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { startLook } from '../../../shared/model/look';
import { kept } from '../../../shared/model/marks';
import { handCollection, takeOut } from './collections';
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

/** Photos in the order they show, whichever was picked first: what is made of them goes by it. */
export const asShown = (ids: Iterable<string>): string[] => {
  const all = new Set(ids);
  const shown = showing.ids.filter((id) => all.delete(id));
  return [...shown, ...all];
};

/** The photo being opened, which says so. */
export const useOpening = create<{ id: string | null }>()(() => ({ id: null }));

/** Opens photos: one, or several together with the first of them shown. */
export async function openPicked(ids: readonly string[]) {
  if (!ids.length || useOpening.getState().id) return;
  // One the filter no longer finds opens all the same.
  const all = asShown(ids);
  useOpening.setState({ id: all[0] });
  try {
    if (all.length > 1) await openWorks(all);
    else await openWork(all[0]);
  } finally {
    useOpening.setState({ id: null });
  }
}

/**
 * Puts a copy of each in Recent, to be edited another way: the same file
 * underneath, the edits its own.
 */
export const duplicatePicked = (ids: readonly string[]) =>
  kept(
    copyInRecent(ids).then((copies) => {
      toast.add({
        title:
          copies.length > 1
            ? translate('{count} photos duplicated', { count: copies.length })
            : translate('Photo duplicated'),
        description: translate(
          'The photo’s file stays one. Only the edits are apart.',
        ),
      });
    }),
  );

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

type Stacks = readonly { id: string; works: readonly string[] }[];

/** These photos, and every one of a closed stack that shows as its top. */
export function withStacked(ids: readonly string[], stacks: Stacks): string[] {
  const closed = new Set(
    showing.list.flatMap(({ id, stack }) =>
      stack && !stack.open && ids.includes(id) ? [stack.id] : [],
    ),
  );
  const all = new Set(ids);
  for (const stack of stacks) {
    if (closed.has(stack.id)) for (const id of stack.works) all.add(id);
  }
  return [...all];
}

const leftOut = (ids: readonly string[]) => {
  if (ids.some((id) => useLibrary.getState().picked.has(id))) pickNone();
};

/** Takes photos out of Recent; a notice brings them back. Every photo of a closed stack goes. */
export function removePicked(ids: readonly string[], stacks: Stacks) {
  removeFromRecent(withStacked(ids, stacks));
  leftOut(ids);
}

/** Takes photos out of where they are looked at: the collection chosen by hand, else Recent. */
export function removeHere(ids: readonly string[], stacks: Stacks) {
  const collection = handCollection();
  if (!collection) {
    removePicked(ids, stacks);
    return;
  }
  takeOut(collection, withStacked(ids, stacks));
  leftOut(ids);
}

/** Looks at photos large: those picked, or from the one the keys are on. */
export function lookCloser(ids: readonly string[] = []) {
  const { picked, at } = useLibrary.getState();
  if (ids.length) startLook(showing.ids, ids, ids[0]);
  else startLook(showing.ids, [...picked], at);
}
