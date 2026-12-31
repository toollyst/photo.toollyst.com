import {
  type Corners,
  seenPoint,
  type Turn,
  takenPoint,
  WHOLE_CORNERS,
} from '@photo/doc';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/**
 * Four corners as they are seen on a turned photo, clockwise from the one
 * at the top left, and back. The layer has them of the photo as it was
 * taken, in that order.
 */

/** Of the corners as seen, which of the layer's each is. */
function orderOf(turn: Turn): number[] {
  const seen = WHOLE_CORNERS.map((corner) => seenPoint(turn, corner));
  return WHOLE_CORNERS.map(({ x, y }) =>
    seen.findIndex((at) => Math.round(at.x) === x && Math.round(at.y) === y),
  );
}

export const seenCorners = (corners: Corners, turn: Turn): XY[] =>
  orderOf(turn).map((k) => seenPoint(turn, corners[k]));

export function takenCorners(seen: readonly XY[], turn: Turn): Corners {
  const order = orderOf(turn);
  const at = (k: number) => takenPoint(turn, seen[order.indexOf(k)]);
  return [at(0), at(1), at(2), at(3)];
}
