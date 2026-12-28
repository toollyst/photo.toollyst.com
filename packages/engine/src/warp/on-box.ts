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

/** What moves a part of a picture: which place of it shows at one of the result, in its pixels, and past where nothing moves. */
export type Moves = { round: Around; shows(q: Point): Point };

/** Both of two parts, whichever is there. */
export const around = <Box extends Around>(
  a: Box | null,
  b: Box | null,
): Box | null =>
  a && b
    ? {
        ...a,
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom),
      }
    : (a ?? b);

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

/** The field over what is moved. */
export function* onBoxSteps(
  { round, shows }: Moves,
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
