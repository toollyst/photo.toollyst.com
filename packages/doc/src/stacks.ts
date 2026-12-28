import { type LibraryItem, takenOf } from './library';

/*
 * Lightroom's stacks: photos of one moment (a burst, brackets, takes of a
 * pose) kept together under the one on top, shown as that one until opened.
 * A photo is in one stack at most; a stack has two photos at least. Made by
 * hand or by Auto-Stack by Capture Time (photos taken within so many
 * seconds of the one before). Kept by the editor beside collections (by
 * work id, never the person's files); pure.
 */

/** A stack: its photos (work ids), the top one first, and whether it is open. */
export type PhotoStack = { id: string; works: string[]; expanded?: boolean };

/** The longest gap Auto-Stack takes, in seconds (Lightroom's: an hour). */
export const MAX_STACK_GAP = 3600;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Stacks of two photos or more, each photo in the first stack that has it. */
function tidy(stacks: readonly PhotoStack[]): PhotoStack[] {
  const seen = new Set<string>();
  return stacks.flatMap((stack) => {
    const works = stack.works.filter((id) => !seen.has(id) && seen.add(id));
    if (works.length < 2) return [];
    return [{ ...stack, works }];
  });
}

/** Stacks as kept, read back; damaged ones are left out. */
export function readStacks(raw: unknown): PhotoStack[] {
  if (!Array.isArray(raw)) return [];
  const ids = new Set<string>();
  return tidy(
    raw.flatMap((each): PhotoStack[] => {
      if (!isObject(each) || typeof each.id !== 'string' || !each.id) return [];
      if (ids.has(each.id) || !Array.isArray(each.works)) return [];
      ids.add(each.id);
      const works = each.works.filter(
        (work): work is string => typeof work === 'string',
      );
      return [
        {
          id: each.id,
          works,
          ...(each.expanded === true ? { expanded: true } : {}),
        },
      ];
    }),
  );
}

/** The stack a photo is in. */
export const stackOf = (stacks: readonly PhotoStack[], work: string) =>
  stacks.find((stack) => stack.works.includes(work));

/**
 * Stacks photos (Photo › Stacking › Group into Stack): the first given on
 * top. A stack one of them is in joins it, its photos after the ones given.
 * Null when fewer than two photos would be in it.
 */
export function stackWorks(
  stacks: readonly PhotoStack[],
  works: readonly string[],
  id: string = crypto.randomUUID(),
): { stacks: PhotoStack[]; id: string } | null {
  const joined = stacks.filter((stack) =>
    stack.works.some((work) => works.includes(work)),
  );
  const all = [
    ...new Set([...works, ...joined.flatMap((stack) => stack.works)]),
  ];
  if (all.length < 2) return null;
  return {
    stacks: tidy([
      ...stacks.filter((stack) => !joined.includes(stack)),
      { id, works: all },
    ]),
    id,
  };
}

/** Unstacks a stack: its photos stay, on their own. Null when there is none. */
export function unstack(
  stacks: readonly PhotoStack[],
  id: string,
): PhotoStack[] | null {
  if (!stacks.some((stack) => stack.id === id)) return null;
  return stacks.filter((stack) => stack.id !== id);
}

/**
 * Photos out of their stacks (Remove from Stack, or photos that went): a
 * stack left with one photo is no stack.
 */
export const leaveStacks = (
  stacks: readonly PhotoStack[],
  works: readonly string[],
): PhotoStack[] =>
  tidy(
    stacks.map((stack) => ({
      ...stack,
      works: stack.works.filter((work) => !works.includes(work)),
    })),
  );

/** Puts a photo on top of its stack. Null when it is in none. */
export function moveToTop(
  stacks: readonly PhotoStack[],
  work: string,
): PhotoStack[] | null {
  const stack = stackOf(stacks, work);
  if (!stack) return null;
  return stacks.map((each) =>
    each === stack
      ? { ...each, works: [work, ...each.works.filter((id) => id !== work)] }
      : each,
  );
}

/** Opens a stack (every photo shows) or closes it (its top only). */
export function expandStack(
  stacks: readonly PhotoStack[],
  id: string,
  expanded: boolean,
): PhotoStack[] | null {
  if (!stacks.some((stack) => stack.id === id)) return null;
  return stacks.map((stack) => {
    if (stack.id !== id) return stack;
    const { expanded: _, ...closed } = stack;
    return expanded ? { ...closed, expanded: true } : closed;
  });
}

/**
 * Auto-Stack by Capture Time: photos in no stack yet, by when their files
 * say they were taken, each within `seconds` of the one before stacked
 * together, the first taken on top. Photos with no capture time are left
 * as they are. The stacks, and the new ones' ids.
 */
export function autoStack(
  stacks: readonly PhotoStack[],
  items: readonly LibraryItem[],
  seconds: number,
  makeId: () => string = () => crypto.randomUUID(),
): { stacks: PhotoStack[]; made: string[] } {
  const gap = Math.min(Math.max(seconds, 0), MAX_STACK_GAP) * 1000;
  const taken = items
    .filter((item) => !stackOf(stacks, item.id))
    .map((item) => ({ id: item.id, at: takenOf(item.info, item.file) }))
    .filter((item): item is { id: string; at: number } => item.at !== null)
    .sort((a, b) => a.at - b.at);
  const runs: string[][] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (const { id, at } of taken) {
    if (at - last <= gap && runs.length) runs[runs.length - 1].push(id);
    else runs.push([id]);
    last = at;
  }
  const made = runs
    .filter((run) => run.length > 1)
    .map((works) => ({ id: makeId(), works }));
  return {
    stacks: [...stacks, ...made],
    made: made.map((stack) => stack.id),
  };
}

/** A photo as a stacked list shows it: in which stack, how many, on top. */
export type StackedItem<Item> = Item & {
  stack?: { id: string; count: number; top: boolean; open?: true };
};

/**
 * Photos as the library grid shows them with stacks: a closed stack as its
 * top photo alone (wherever its first photo comes), an open one with every
 * photo, each said to be in it. In the order of `items`; a photo filtered
 * out stays out.
 */
export function stackedItems<Item extends { id: string }>(
  items: readonly Item[],
  stacks: readonly PhotoStack[],
): StackedItem<Item>[] {
  if (!stacks.length) return [...items];
  const shown = new Set(items.map((item) => item.id));
  const inStack = new Map<string, PhotoStack>();
  /** The photo a closed stack shows: the first of it the view has. */
  const standsFor = new Map<PhotoStack, string | undefined>();
  for (const stack of stacks) {
    for (const work of stack.works) {
      if (!inStack.has(work)) inStack.set(work, stack);
    }
    standsFor.set(
      stack,
      stack.works.find((work) => shown.has(work)),
    );
  }
  return items.flatMap((item): StackedItem<Item>[] => {
    const stack = inStack.get(item.id);
    if (!stack) return [item];
    if (!stack.expanded && standsFor.get(stack) !== item.id) return [];
    const about = {
      id: stack.id,
      count: stack.works.length,
      top: stack.works[0] === item.id,
      ...(stack.expanded ? { open: true as const } : {}),
    };
    return [{ ...item, stack: about }];
  });
}
