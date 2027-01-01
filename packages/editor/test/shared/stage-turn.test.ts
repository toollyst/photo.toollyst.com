import { describe, expect, it } from 'vitest';

import {
  flatBounds,
  flatPoint,
  flatWay,
  roundTurned,
  saidTurn,
  seenWay,
} from '../../src/shared/lib/stage-turn';

describe('a turned view', () => {
  it('says an angle one way', () => {
    expect([0, 360, 190, -190, 180, -180, 29.96].map(saidTurn)).toEqual([
      0, 0, -170, 170, 180, 180, 30,
    ]);
  });

  it('goes there and back, turned and mirrored', () => {
    for (const turn of [0, 30, 90, -135, 180]) {
      for (const flipped of [false, true]) {
        const way = { x: 13, y: -7 };
        const back = flatWay(seenWay(way, { turn, flipped }), {
          turn,
          flipped,
        });
        expect(back.x).toBeCloseTo(13, 9);
        expect(back.y).toBeCloseTo(-7, 9);
      }
    }
  });

  it('turns clockwise, as it is seen', () => {
    expect(seenWay({ x: 1, y: 0 }, { turn: 90, flipped: false })).toEqual({
      x: 0,
      y: 1,
    });
    expect(seenWay({ x: 1, y: 0 }, { turn: 90, flipped: true }).y).toBe(-1);
  });

  it('keeps the point it is turned round, and quarter turns whole', () => {
    const center = { x: 100, y: 50 };
    const view = { turn: 90, flipped: false };
    expect(flatPoint(center, center, view)).toEqual(center);
    expect(flatPoint({ x: 100, y: 60 }, center, view)).toEqual({
      x: 110,
      y: 50,
    });
  });

  it('has room round all of it', () => {
    expect(roundTurned({ width: 40, height: 20 }, { turn: 90 })).toEqual({
      width: 20,
      height: 40,
    });
    const round = flatBounds(
      { left: 0, top: 0, width: 100, height: 100 },
      { x: 50, y: 50 },
      { turn: 45, flipped: true },
    );
    expect(round.width).toBeCloseTo(100 * Math.SQRT2, 9);
    expect(round.left + round.width / 2).toBeCloseTo(50, 9);
  });
});
