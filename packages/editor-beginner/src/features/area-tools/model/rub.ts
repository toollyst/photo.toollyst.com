import type { AreaOp } from '@photo/engine';
import { create } from 'zustand';

import { beginBrushAt } from '../../../shared/model/tools/px-brush';

/*
 * The brushes that select: the one rubbed over the photo, which spreads to
 * the edges of what it is on or stays as it is painted, and the one things
 * are brushed over with. What a stroke does, set for this visit.
 */

export const QUICK_TOOL = 'quick-selection';
/** The object tool's brush: its own size. */
export const OBJECT_BRUSH = 'select-object';

// Wide enough for a stroke to tell what the thing is like, not only one spot of it.
beginBrushAt(QUICK_TOOL, 0.06);
beginBrushAt(OBJECT_BRUSH, 0.06);

type Rub = {
  /** A stroke takes away. */
  back: boolean;
  /** ⌥ is held: the other way round. */
  turned: boolean;
  /** It runs out to the edges of what it is on; else what is painted is selected. */
  spreads: boolean;
  /** How soft its edge is as it is painted, 0–100. */
  soft: number;
};

export const useRub = create<Rub>(() => ({
  back: false,
  turned: false,
  spreads: true,
  soft: 0,
}));

export const takesAway = ({ back, turned }: Pick<Rub, 'back' | 'turned'>) =>
  back !== turned;

/** What a drag with the object tool does. */
export const useObjectDrag = create<{ paints: boolean }>(() => ({
  paints: false,
}));

/** The brushes do what the next part of a mask was said to: a box alone finds what is kept of the rest. */
export function rubFor(op: AreaOp) {
  useRub.setState({ back: op === 'subtract' });
  if (op === 'intersect') useObjectDrag.setState({ paints: false });
}
