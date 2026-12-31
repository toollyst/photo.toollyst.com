import type { Rect } from '@photo/engine';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * The box a rectangle or an ellipse is drawn in, in whole pixels of the
 * picture: from the pixel pressed to the pixel let go of, both in it. It
 * may reach past the picture. Pure.
 */

export type { XY };

/** How a box is held to a shape while it is drawn. */
export type BoxFit =
  /** As the hand goes. */
  | { fit: 'free' }
  /** Its sides in a ratio, by how far the hand went. */
  | { fit: 'ratio'; width: number; height: number }
  /** So many pixels, put where the hand is. */
  | { fit: 'size'; width: number; height: number };

const whole = (n: number) => Math.max(1, Math.round(n));

/** One axis: from where it starts, `size` long, the way the hand went. */
const along = (start: number, now: number, size: number, middle: boolean) =>
  middle
    ? Math.floor(start) - Math.floor((size - 1) / 2)
    : now < start
      ? Math.floor(start) + 1 - size
      : Math.floor(start);

/**
 * The box from `start` to `now` (pixels of the picture, with fractions).
 * `square`: its sides the same; `middle`: `start` is its middle.
 */
export function boxFrom(
  start: XY,
  now: XY,
  how: BoxFit,
  {
    square = false,
    middle = false,
  }: { square?: boolean; middle?: boolean } = {},
): Rect {
  if (how.fit === 'size') {
    // It goes with the hand: nothing of it is drawn out.
    const [width, height] = [whole(how.width), whole(how.height)];
    return {
      x: middle ? along(now.x, now.x, width, true) : Math.floor(now.x),
      y: middle ? along(now.y, now.y, height, true) : Math.floor(now.y),
      width,
      height,
    };
  }
  const reach = (from: number, to: number) => {
    const pixels = Math.abs(Math.floor(to) - Math.floor(from)) + 1;
    return middle ? pixels * 2 - 1 : pixels;
  };
  let width = reach(start.x, now.x);
  let height = reach(start.y, now.y);
  const ratio =
    how.fit === 'ratio' && how.width > 0 && how.height > 0
      ? how.width / how.height
      : square
        ? 1
        : null;
  if (ratio !== null) {
    // The longer way the hand went says how large.
    if (width / height > ratio) height = whole(width / ratio);
    else width = whole(height * ratio);
  }
  return {
    x: along(start.x, now.x, width, middle),
    y: along(start.y, now.y, height, middle),
    width,
    height,
  };
}
