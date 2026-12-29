import { type KeyCommand, msg } from '@photo/editor';
import type { EdgeBrush } from '@photo/engine';
import { create } from 'zustand';

/*
 * The brush that refines the edge of what is selected: what a stroke does,
 * set for this visit, and what ⌥ held makes of it.
 */

export const useRefineBrush = create<{
  /** What a stroke is chosen to do. */
  brush: EdgeBrush;
  /** ⌥ is held: the other way round. */
  turned: boolean;
}>(() => ({ brush: 'find', turned: false }));

const TURNED: Record<EdgeBrush, EdgeBrush> = {
  find: 'back',
  back: 'find',
  add: 'take',
  take: 'add',
};

/** What a stroke does, ⌥ held or not. */
export const strokeDoes = (brush: EdgeBrush, turned: boolean): EdgeBrush =>
  turned ? TURNED[brush] : brush;

/** The keys while the edge is refined: bound again in Settings › Keys. */
export const REFINE_KEYS = {
  look: { id: 'refine.look', what: msg('Next view of the edge'), keys: ['f'] },
  before: {
    id: 'refine.before',
    what: msg('Edge before, while held'),
    keys: ['shift+f'],
  },
} satisfies Record<string, KeyCommand>;
