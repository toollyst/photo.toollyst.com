import {
  type Corners,
  seenPoint,
  type Turn,
  takenPoint,
  WHOLE_CORNERS,
} from '@photo/doc';
import { clamp } from '@photo/engine';

export type XY = { x: number; y: number };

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

/** Which corners a handle moves: one, or the two of a side. */
export type Handle =
  | { kind: 'corner'; at: number }
  | { kind: 'side'; at: number };

export const cornersOfHandle = ({ kind, at }: Handle): number[] =>
  kind === 'corner' ? [at] : [at, (at + 1) % 4];

/** The corners with a handle's moved by so much, as far as the photo goes. */
export function moved(corners: readonly XY[], handle: Handle, by: XY): XY[] {
  const of = cornersOfHandle(handle);
  const room = (axis: 'x' | 'y') => {
    const all = of.map((k) => corners[k][axis]);
    return clamp(by[axis], -Math.min(...all), 1 - Math.max(...all));
  };
  const [x, y] = [room('x'), room('y')];
  return corners.map((corner, k) =>
    of.includes(k) ? { x: corner.x + x, y: corner.y + y } : corner,
  );
}

/** Where a handle is: its corner, or the middle of its side. */
export function placeOf(corners: readonly XY[], handle: Handle): XY {
  const all = cornersOfHandle(handle).map((k) => corners[k]);
  return {
    x: all.reduce((sum, { x }) => sum + x, 0) / all.length,
    y: all.reduce((sum, { y }) => sum + y, 0) / all.length,
  };
}
