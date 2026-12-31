import { describe, expect, it } from 'vitest';

import {
  type Corners,
  CROP_TOOL,
  NOT_TURNED,
  onItsSide,
  PERSPECTIVE_CROP_TOOL,
  type PhotoDocument,
  perspectiveCropOf,
  removePerspectiveCrop,
  seenPoint,
  setPerspectiveCrop,
  setToolProp,
  TURN_TOOL,
  type Turn,
  type TurnBy,
  takenPoint,
  turnedBy,
  turnOf,
  WHOLE_CORNERS,
} from '../../src';
import { after, EMPTY, tools } from '../fixtures';

const SIZE = { width: 4000, height: 3000 };

const set = (
  photo: PhotoDocument,
  toolId: string,
  prop: string,
  value: unknown,
) =>
  after(
    photo,
    setToolProp(photo, { toolId, path: `layer.${prop}`, value, others: [] }),
  );

const CORNERS: Corners = [
  { x: 0.2, y: 0.1 },
  { x: 0.8, y: 0.2 },
  { x: 0.9, y: 0.9 },
  { x: 0.1, y: 0.8 },
];

describe('a perspective crop', () => {
  it('lets the crop and the straightening go the first time, and keeps those made since', () => {
    let photo = set(EMPTY, TURN_TOOL, 'rotate', 90);
    photo = set(photo, TURN_TOOL, 'angle', 4);
    photo = set(photo, CROP_TOOL, 'area', {
      x: 0.5,
      y: 0,
      width: 0.5,
      height: 1,
    });
    const before = photo;
    photo = after(
      photo,
      setPerspectiveCrop(photo, { corners: CORNERS, aspect: '0.7:1' }, SIZE),
    );
    expect(tools(photo)).toEqual([PERSPECTIVE_CROP_TOOL, TURN_TOOL]);
    expect(turnOf(photo)).toEqual({ ...NOT_TURNED, rotate: 90 });
    expect(perspectiveCropOf(photo)).toMatchObject({
      corners: CORNERS,
      aspect: '0.7:1',
    });
    expect(before.steps).toHaveLength(2);

    photo = set(photo, CROP_TOOL, 'aspect', '1:1');
    photo = set(photo, TURN_TOOL, 'angle', 2);
    const moved: Corners = [{ x: 0.25, y: 0.1 }, ...CORNERS.slice(1)] as never;
    photo = after(
      photo,
      setPerspectiveCrop(photo, { corners: moved, aspect: '0.7:1' }, SIZE),
    );
    expect(tools(photo)).toEqual([PERSPECTIVE_CROP_TOOL, TURN_TOOL, CROP_TOOL]);
    expect(turnOf(photo).angle).toBe(2);
    expect(perspectiveCropOf(photo)?.corners[0]).toEqual({ x: 0.25, y: 0.1 });
    // The same again is nothing to do.
    expect(
      setPerspectiveCrop(photo, { corners: moved, aspect: '0.7:1' }, SIZE),
    ).toBeNull();
    expect(tools(after(photo, removePerspectiveCrop(photo)))).toEqual([
      TURN_TOOL,
      CROP_TOOL,
    ]);
  });

  it('isn’t made of corners that cross or are in one place', () => {
    const [a, b, c, d] = CORNERS;
    for (const corners of [
      [b, a, c, d],
      [a, a, a, a],
    ] as unknown as Corners[]) {
      expect(
        setPerspectiveCrop(EMPTY, { corners, aspect: 'free' }, SIZE),
      ).toBeNull();
    }
    expect(perspectiveCropOf(EMPTY)).toBeNull();
    expect(WHOLE_CORNERS).toHaveLength(4);
  });
});

/** Where a point is after a layer's turn, straightening too, round the middle of a square. */
const drawn = (turn: Turn, p: { x: number; y: number }) => {
  const seen = seenPoint(turn, p);
  const a = (turn.angle * Math.PI) / 180;
  const [x, y] = [seen.x - 0.5, seen.y - 0.5];
  return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

describe('turning what is seen', () => {
  const P = { x: 0.2, y: 0.35 };
  const does: Record<TurnBy, (x: number, y: number) => number[]> = {
    right: (x, y) => [-y, x],
    left: (x, y) => [y, -x],
    'flip-horizontal': (x, y) => [-x, y],
    'flip-vertical': (x, y) => [x, -y],
  };

  it('is what the button says, however it is turned already', () => {
    for (const rotate of [0, 90, 180, 270]) {
      for (const flipH of [false, true]) {
        for (const flipV of [false, true]) {
          for (const angle of [0, 7]) {
            const turn = { rotate, flipH, flipV, angle };
            const [x, y] = drawn(turn, P);
            for (const by of Object.keys(does) as TurnBy[]) {
              const next = drawn(turnedBy(turn, by), P);
              const wanted = does[by](x, y);
              expect(next[0], `${by} ${rotate}`).toBeCloseTo(wanted[0], 9);
              expect(next[1], `${by} ${rotate}`).toBeCloseTo(wanted[1], 9);
            }
            const back = takenPoint(turn, seenPoint(turn, P));
            expect(back.x).toBeCloseTo(P.x, 12);
            expect(back.y).toBeCloseTo(P.y, 12);
          }
        }
      }
    }
    expect(onItsSide({ rotate: 270 })).toBe(true);
    expect(onItsSide({ rotate: 180 })).toBe(false);
  });
});
