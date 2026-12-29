import type { Merged } from '@photo/doc';
import { create } from 'zustand';

/** What the merge dialog is open for: the photos, and how they were merged when it is once more; null: it isn't. */
export const useMergeAsk = create<{
  asked: { ids: readonly string[]; again?: Merged } | null;
}>()(() => ({ asked: null }));

/** Asks how photos are merged into one. */
export function askMerge(ids: readonly string[]) {
  if (ids.length > 1) useMergeAsk.setState({ asked: { ids } });
}

/** Asks it of the photos one was merged of, as it was. */
export const askMergeAgain = (again: Merged) =>
  useMergeAsk.setState({ asked: { ids: again.of, again } });

export const closeMerge = () => useMergeAsk.setState({ asked: null });
