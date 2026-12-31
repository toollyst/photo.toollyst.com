import { type DrawnShape, pointsOn, type ShapeInput } from '@photo/doc';
import type { Size } from '@photo/engine';
import { create } from 'zustand';

import type { Held, XY } from '../../../shared/lib/stage/drag-on-stage';
import { usePaint } from '../../../shared/model/tools/paint';
import { usePathLook } from '../../../shared/model/tools/path-look';

export const SHAPES = 'shapes';

type State = {
  shape: DrawnShape;
  /** Filled with the color, or outlined in it. */
  filled: boolean;
  /** What each has of its own: how many points, how deep, how round (%). */
  sides: number;
  points: number;
  depth: number;
  round: number;
  /** As large as the last was, in the photo's pixels: a press alone draws one so. */
  size: Size | null;
};

/** What is drawn and how, for this visit. */
export const useShapes = create<State>(() => ({
  shape: 'rect',
  filled: true,
  sides: 6,
  points: 5,
  depth: 50,
  round: 0,
  size: null,
}));

/** Those that are filled or outlined, as asked. */
export const hasFill = (shape: DrawnShape) => shape !== 'line';
/** Those whose corners are rounded. */
export const hasRound = (shape: DrawnShape) =>
  shape === 'rect' ||
  shape === 'polygon' ||
  shape === 'star' ||
  shape === 'bubble';

/** What a drag between two of the photo's pixels draws. */
export function inputOf(
  [from, to]: readonly [XY, XY],
  frame: Size,
): ShapeInput {
  const { shape, filled, sides, points, depth, round } = useShapes.getState();
  const share = ({ x, y }: XY) => ({ x: x / frame.width, y: y / frame.height });
  return {
    shape,
    from: share(from),
    to: share(to),
    color: usePaint.getState().color,
    filled,
    width: usePathLook.getState().width,
    ...(shape === 'polygon' ? { points: sides } : {}),
    ...(shape === 'star' ? { points, depth } : {}),
    ...(hasRound(shape) ? { radius: round } : {}),
  };
}

/** An eighth of a turn, that ⇧ keeps a line to. */
const EIGHTH = Math.PI / 4;

/** The ends of a drag with ⇧ and ⌥ as they are held: as wide as high, or an eighth of a turn; from its middle. */
export function endsOf(
  from: XY,
  hand: XY,
  { shift, alt }: Held,
): readonly [XY, XY] {
  const { shape } = useShapes.getState();
  const [dx, dy] = [hand.x - from.x, hand.y - from.y];
  let to = hand;
  if (shift && pointsOn(shape)) {
    const angle = Math.round(Math.atan2(dy, dx) / EIGHTH) * EIGHTH;
    const long = Math.hypot(dx, dy);
    to = {
      x: from.x + long * Math.cos(angle),
      y: from.y + long * Math.sin(angle),
    };
  } else if (shift) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    to = {
      x: from.x + side * Math.sign(dx || 1),
      y: from.y + side * Math.sign(dy || 1),
    };
  }
  return [alt ? { x: 2 * from.x - to.x, y: 2 * from.y - to.y } : from, to];
}

/** The ends of one as large as the last, its middle at a place. */
export function endsAt({ x, y }: XY, frame: Size): readonly [XY, XY] {
  const { shape, size } = useShapes.getState();
  const side = Math.min(frame.width, frame.height) / 4;
  const { width, height } = size ?? { width: side, height: side };
  const [w, h] = [width / 2, pointsOn(shape) && !size ? 0 : height / 2];
  return [
    { x: x - w, y: y - h },
    { x: x + w, y: y + h },
  ];
}
