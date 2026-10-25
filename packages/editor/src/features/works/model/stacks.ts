import {
  autoStack,
  expandStack,
  leaveStacks,
  moveToTop,
  type PhotoFilter,
  type PhotoStack,
  type StackedItem,
  stackedItems,
  stackWorks,
  unstack,
} from '@photo/doc';

import { changeKeptStacks, loadStacks } from '../../../entities/work';
import { findPhotos, type LibraryPhoto, libraryPhotos } from './library';

/*
 * Lightroom's stacks over the library's photos: Group into Stack, Unstack,
 * Remove from Stack, Move to Top of Stack, Expand and Collapse, and
 * Auto-Stack by Capture Time. A photo is its work's id. No screen offers
 * them yet; the agent's tools call these.
 */

/** The stacks, as kept. */
export const photoStacks = (): Promise<PhotoStack[]> => loadStacks();

/**
 * Changes the stacks from what was kept last, in their turn (doc's stack
 * edits make the change; null: nothing to change). The stacks kept, or null.
 */
export const changePhotoStacks = (
  change: (stacks: PhotoStack[]) => PhotoStack[] | null,
) => changeKeptStacks(change);

/** Changes the stacks; false when the change had nothing to change. */
const changeStacks = async (
  change: (stacks: PhotoStack[]) => PhotoStack[] | null,
): Promise<boolean> =>
  (await changeKeptStacks((stacks) => {
    const next = change(stacks);
    return next && JSON.stringify(next) !== JSON.stringify(stacks)
      ? next
      : null;
  })) !== null;

/** Stacks photos, the first on top (a stack one is in joins); its id, or null. */
export async function stackPhotos(ids: readonly string[]) {
  let id: string | null = null;
  await changeKeptStacks((stacks) => {
    const made = stackWorks(stacks, ids);
    id = made?.id ?? null;
    return made?.stacks ?? null;
  });
  return id;
}

/** Unstacks a stack; its photos stay. */
export const unstackPhotos = (id: string) =>
  changeStacks((stacks) => unstack(stacks, id));

/** Takes photos out of their stacks. */
export const removeFromStack = (ids: readonly string[]) =>
  changeStacks((stacks) => leaveStacks(stacks, ids));

/** Puts a photo on top of its stack. */
export const moveToStackTop = (id: string) =>
  changeStacks((stacks) => moveToTop(stacks, id));

/** Opens a stack (every photo shows) or closes it. */
export const expandPhotoStack = (id: string, expanded: boolean) =>
  changeStacks((stacks) => expandStack(stacks, id, expanded));

/**
 * Auto-Stack by Capture Time: photos in no stack, each taken within
 * `seconds` of the one before, stacked. The new stacks' ids.
 */
export async function autoStackPhotos(seconds: number): Promise<string[]> {
  const photos = await libraryPhotos();
  let made: string[] = [];
  await changeKeptStacks((now) => {
    const auto = autoStack(now, photos, seconds);
    made = auto.made;
    return made.length ? auto.stacks : null;
  });
  return made;
}

/**
 * The photos a filter finds (all with none), newest first, as the grid
 * shows them with stacks: a closed stack as its top photo.
 */
export async function stackedPhotos(
  filter: PhotoFilter = {},
): Promise<StackedItem<LibraryPhoto>[]> {
  return stackedItems(await findPhotos(filter), await loadStacks());
}
