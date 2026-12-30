import type { Box } from '../brush/paint';
import type { Size, Stroke } from '../core/types';

/*
 * What the window and the brush worker say to each other: a stroke painted
 * while the hand draws it (`brush/live.ts`), by a thread of its own, and
 * laid over the stage's picture by the window. The window sends all of a
 * stroke's points each time, the next once the last came.
 */

export type BrushWorkerRequest =
  /** Another stroke, on a picture so many pixels large; `within`: the part of it that is seen. */
  | { type: 'begin'; id: number; size: Size; within: Box; seed: number }
  /** It as it is by now. */
  | { type: 'go'; id: number; stroke: Stroke }
  /** Nothing more is asked of it. */
  | { type: 'end'; id: number };

export type BrushWorkerMessage = {
  id: number;
  /** The paint there is now in one box, in place of what there was; null: none changed. Handed over. */
  drawn: { box: Box; picture: ImageBitmap } | null;
  /** How long it took, in ms. */
  took: number;
};
