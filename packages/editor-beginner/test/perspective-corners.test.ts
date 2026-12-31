import { type Corners, NOT_TURNED, type Turn, WHOLE_CORNERS } from '@photo/doc';
import { describe, expect, it } from 'vitest';

import {
  seenCorners,
  takenCorners,
} from '../src/features/perspective-crop-tool/lib/corners';
import { moved, placeOf } from '../src/shared/lib/stage/corners';

const TURNS: Turn[] = [0, 90, 180, 270].flatMap((rotate) =>
  [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ].map(([flipH, flipV]) => ({ ...NOT_TURNED, rotate, flipH, flipV })),
);

const LEANING: Corners = [
  { x: 0.1, y: 0.2 },
  { x: 0.8, y: 0.1 },
  { x: 0.9, y: 0.7 },
  { x: 0.2, y: 0.9 },
];

describe('four corners on a turned photo', () => {
  it('are seen clockwise from the top left, and are the same again', () => {
    for (const turn of TURNS) {
      const whole = seenCorners(WHOLE_CORNERS, turn);
      for (const [k, { x, y }] of whole.entries()) {
        expect(x).toBeCloseTo(WHOLE_CORNERS[k].x);
        expect(y).toBeCloseTo(WHOLE_CORNERS[k].y);
      }
      const back = takenCorners(seenCorners(LEANING, turn), turn);
      for (const [k, { x, y }] of back.entries()) {
        expect(x).toBeCloseTo(LEANING[k].x);
        expect(y).toBeCloseTo(LEANING[k].y);
      }
    }
  });

  it('move by their handle as far as the photo goes', () => {
    const corners = seenCorners(LEANING, NOT_TURNED);
    const [first] = moved(
      corners,
      { kind: 'corner', at: 0 },
      { x: -1, y: 0.1 },
    );
    expect(first.x).toBeCloseTo(0);
    expect(first.y).toBeCloseTo(0.3);
    // A side goes as one: the corner that meets the edge first stops both.
    const top = { kind: 'side', at: 0 } as const;
    const up = moved(corners, top, { x: 0, y: -1 });
    expect(up[0].y).toBeCloseTo(0.1);
    expect(up[1].y).toBeCloseTo(0);
    expect(up[2]).toEqual(corners[2]);
    expect(placeOf(corners, top).x).toBeCloseTo(0.45);
  });
});
