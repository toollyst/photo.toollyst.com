import type { Steps } from '../selection/edging/plane';
import { type LiquifyField, smoothSteps } from './field';
import type { ReadBox } from './read';

/*
 * What moves only a part of a picture, as a field over that part alone: a
 * small face in a large photo is bent as finely as a large one. Pure.
 */

type Point = { x: number; y: number };

/** Part of a picture, in pixels. */
export type Around = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

/** A field over a part of a picture: `box`, in its whole pixels. */
export type FieldOnBox = { box: ReadBox; field: LiquifyField };

/** Cells of the field's longer side over the part that moves. */
const SIDE = 1024;
/** And how near each of them is to what moves it, in cells. */
const WITHIN = 0.03;

/** The whole pixels of a `width` × `height` picture within `round`; null when none are. */
export function pixelsIn(
  round: Around,
  width: number,
  height: number,
): ReadBox | null {
  const box = {
    left: Math.max(0, Math.floor(round.left)),
    top: Math.max(0, Math.floor(round.top)),
    right: Math.min(width, Math.ceil(round.right)),
    bottom: Math.min(height, Math.ceil(round.bottom)),
  };
  return box.right > box.left && box.bottom > box.top ? box : null;
}

/** The field over `round` of what shows at each place of the result (`shows`: the place of the picture, in its pixels). */
export function* onBoxSteps(
  round: Around,
  shows: (q: Point) => Point,
  width: number,
  height: number,
  side = SIDE,
): Steps<FieldOnBox | null> {
  const box = pixelsIn(round, width, height);
  if (!box) return null;
  const { left, top } = box;
  const wide = box.right - left;
  const high = box.bottom - top;
  const field = yield* smoothSteps(
    wide,
    high,
    { left: 0, top: 0, right: wide, bottom: high },
    (q) => {
      const from = shows({ x: q.x + left, y: q.y + top });
      return { x: from.x - q.x - left, y: from.y - q.y - top };
    },
    { side, within: WITHIN },
  );
  return field && { box, field };
}
