import type { ShapeHandle } from '../handles';
import { type BodyShape, measureBody } from './field';
import type { Point } from './points';

/*
 * The places on a body a hand drags it by: its shoulders, waist and hips at
 * either side, an arm and a thigh, and the ankles for longer legs. Pure.
 */

export type BodyHandle = ShapeHandle<keyof BodyShape>;

const flip = ({ x, y }: Point): Point => ({ x: -x, y: -y });

/** The places on a body, on a picture `width` × `height`; none where there is no body. */
export function bodyHandles(
  points: readonly number[],
  width: number,
  height: number,
): BodyHandle[] {
  const body = measureBody(points, width, height);
  if (!body) return [];
  const { joints: j, shoulders, hips, ankles, u, v, length } = body;
  const { shoulderHalf, hipHalf } = body;
  const SIDES = [1, -1] as const;
  /** Either side of it, so far down it and so far out. */
  const sides = (
    key: 'shoulders' | 'waist' | 'hips',
    from: Point,
    down: number,
    out: number,
  ) =>
    SIDES.map(
      (side): BodyHandle => ({
        id: `${key}-${side > 0 ? 'right' : 'left'}`,
        part: 'body',
        at: {
          x: from.x + v.x * down + u.x * out * side,
          y: from.y + v.y * down + u.y * out * side,
        },
        drags: [{ key, along: side > 0 ? u : flip(u) }],
      }),
    );
  /** Beside a bone, on its side away from the middle. */
  const beside = (
    key: 'arms' | 'thighs',
    side: 'left' | 'right',
    a: Point,
    b: Point,
    half: number,
  ): BodyHandle[] => {
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const long = Math.hypot(dx, dy);
    if (long < 1) return [];
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const over = { x: dy / long, y: -dx / long };
    const out =
      (middle.x - hips.x) * u.x + (middle.y - hips.y) * u.y >= 0 ? 1 : -1;
    const along = (over.x * u.x + over.y * u.y) * out >= 0 ? over : flip(over);
    return [
      {
        id: `${key}-${side}`,
        part: 'body',
        at: {
          x: middle.x + along.x * half * 0.9,
          y: middle.y + along.y * half * 0.9,
        },
        drags: [{ key, along }],
      },
    ];
  };
  return [
    ...sides('waist', shoulders, 0.75 * length, hipHalf * 1.25),
    ...sides('hips', hips, 0.08 * length, hipHalf * 1.6),
    ...sides('shoulders', shoulders, 0.1 * length, shoulderHalf * 1.1),
    {
      id: 'legs',
      part: 'body',
      at: ankles,
      drags: [{ key: 'legs', along: v }],
    },
    ...beside('thighs', 'left', j.leftHip, j.leftKnee, hipHalf * 0.85),
    ...beside('thighs', 'right', j.rightHip, j.rightKnee, hipHalf * 0.85),
    ...beside('arms', 'left', j.leftShoulder, j.leftElbow, shoulderHalf * 0.28),
    ...beside(
      'arms',
      'right',
      j.rightShoulder,
      j.rightElbow,
      shoulderHalf * 0.28,
    ),
  ];
}
