import { findDuplicates, removeFromRecent } from '@photo/editor';
import { create } from 'zustand';

import { markPhotos } from '../../../shared/model/marks';
import { pickNone } from './library';

/*
 * Photos kept twice, found among those asked for and shown side by side:
 * the person says which of each to keep, and what becomes of the others.
 */

type State = {
  /** The photos looked through; null: none are. */
  ids: readonly string[] | null;
  /** How far reading them is; null: it has ended. */
  going: { done: number; total: number } | null;
  groups: readonly (readonly string[])[];
  /** Those that stay. */
  keep: ReadonlySet<string>;
  /** How many were read, and how many couldn't be. */
  read: number;
  failed: number;
  broke: boolean;
};

const NONE: State = {
  ids: null,
  going: null,
  groups: [],
  keep: new Set(),
  read: 0,
  failed: 0,
  broke: false,
};

export const useDuplicates = create<State>()(() => NONE);
const { getState: now, setState: set } = useDuplicates;

let stop: AbortController | null = null;

/** Looks for the photos kept twice among these. */
export async function askDuplicates(ids: readonly string[]) {
  stop?.abort();
  const mine = new AbortController();
  stop = mine;
  set({ ...NONE, ids, going: { done: 0, total: ids.length } });
  let told = 0;
  try {
    const { groups, read, failed } = await findDuplicates({
      ids,
      signal: mine.signal,
      onRead: (done, total) => {
        const time = performance.now();
        if (mine.signal.aborted || (time - told < 100 && done < total)) return;
        told = time;
        set({ going: { done, total } });
      },
    });
    if (mine.signal.aborted) return;
    set({
      going: null,
      groups,
      keep: new Set(groups.map(([first]) => first)),
      read,
      failed: failed.length,
    });
  } catch {
    if (!mine.signal.aborted) set({ going: null, broke: true });
  }
}

export function endDuplicates() {
  stop?.abort();
  stop = null;
  // What was found stays as the dialog goes away.
  set({ ids: null });
}

/** Keeps one, or keeps it no more. */
export function keepDuplicate(id: string, on: boolean) {
  const keep = new Set(now().keep);
  if (on) keep.add(id);
  else keep.delete(id);
  set({ keep });
}

/** Those that don't stay, of the groups where one does: a photo never goes with all its copies. */
export const restOf = ({ groups, keep }: Pick<State, 'groups' | 'keep'>) =>
  groups.flatMap((group) =>
    group.some((id) => keep.has(id)) ? group.filter((id) => !keep.has(id)) : [],
  );

export function rejectRest() {
  const rest = restOf(now());
  endDuplicates();
  pickNone();
  return markPhotos(rest, { flag: 'reject' });
}

export function removeRest() {
  const rest = restOf(now());
  endDuplicates();
  pickNone();
  removeFromRecent(rest);
}
