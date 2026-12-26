import { clamp } from '@photo/engine';

import type { XY } from './drag-on-stage';

/*
 * Four corners on the photo, 0–1 of it, clockwise from the one at the top
 * left, moved by their handles.
 */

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
