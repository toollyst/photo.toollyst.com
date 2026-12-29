import { combinedOutlines } from '@photo/editor';
import type { PathfinderOp, PathOp } from '@photo/engine';
import { create } from 'zustand';

import { pathD } from '../../../shared/lib/path-svg';

export type CombineOp = PathOp | PathfinderOp;

/** What the shapes would be, outlined on the photo while the hand is on a button; null: nothing is looked at. */
export const useCombineLook = create<{
  look: { photoId: string; op: CombineOp; d: string } | null;
}>(() => ({ look: null }));

let asked = 0;

export function lookAtCombined(
  photoId: string,
  ids: readonly string[],
  op: CombineOp,
) {
  const own = ++asked;
  combinedOutlines(photoId, ids, op).then(
    (outlines) => {
      if (own !== asked) return;
      const d = (outlines ?? []).map(({ path }) => pathD(path)).join('');
      useCombineLook.setState({ look: d ? { photoId, op, d } : null });
    },
    // Without the shape tools it is told as it is pressed.
    () => {},
  );
}

export function lookAway() {
  asked++;
  if (useCombineLook.getState().look) useCombineLook.setState({ look: null });
}
