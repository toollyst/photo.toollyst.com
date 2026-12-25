import { type KeyCommand, msg } from '@photo/editor';
import type { EdgeBrush } from '@photo/engine';
import { create } from 'zustand';

/*
 * The brush that refines the edge of what is selected: what a stroke does,
 * set for this visit, and what ⌥ held makes of it.
 */

/** What a stroke is chosen to do. */
export type RefineWith = Exclude<EdgeBrush, 'back'>;

export const useRefineBrush = create<{
  brush: RefineWith;
  /** ⌥ is held: the other way round. */
  turned: boolean;
}>(() => ({ brush: 'find', turned: false }));

const TURNED: Record<RefineWith, EdgeBrush> = {
  find: 'back',
  add: 'take',
  take: 'add',
};

/** What a stroke does, ⌥ held or not. */
export const strokeDoes = (brush: RefineWith, turned: boolean): EdgeBrush =>
  turned ? TURNED[brush] : brush;

/** The keys while the edge is refined: bound again in Settings › Keys. */
export const REFINE_KEYS = {
  look: { id: 'refine.look', what: msg('Next view of the edge'), keys: ['f'] },
  before: {
    id: 'refine.before',
    what: msg('Edge before refining, while held'),
    keys: ['p'],
  },
} satisfies Record<string, KeyCommand>;
