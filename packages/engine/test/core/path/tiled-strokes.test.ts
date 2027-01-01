import { describe, expect, it } from 'vitest';

import {
  symmetricStrokes,
  tiledStrokes,
} from '../../../src/core/path/symmetry';
import type { Stroke } from '../../../src/core/types';

const stroke = (points: number[], size = 4): Stroke => ({
  erase: false,
  size,
  points,
});
const TILE = {
  kind: 'tile',
  x: 0.5,
  y: 0.5,
  angle: 0,
  segments: 6,
  size: 0.5,
} as const;

describe('strokes on a picture that repeats', () => {
  it('one in the middle is itself alone', () => {
    const own = { ...stroke([0.4, 0.5, 0.6, 0.5]), symmetry: TILE };
    expect(tiledStrokes(own, 400, 200)).toEqual([stroke([0.4, 0.5, 0.6, 0.5])]);
  });

  it('one over an edge comes in again from the other side, one over a corner from three', () => {
    const edge = tiledStrokes(stroke([0.9, 0.5, 1.1, 0.5]), 400, 200);
    expect(edge).toHaveLength(2);
    expect(edge[1].points.map((n) => Math.round(n * 100) / 100)).toEqual([
      -0.1, 0.5, 0.1, 0.5,
    ]);
    expect(tiledStrokes(stroke([1, 1, 1, 1]), 400, 200)).toHaveLength(4);
  });

  it('while it is painted there is always one for each picture round it', () => {
    const [copies] = symmetricStrokes(
      [stroke([0.5, 0.5, 0.5, 0.5])],
      TILE,
      400,
      200,
    );
    expect(copies).toHaveLength(9);
    expect(copies[0].points).toEqual([0.5, 0.5, 0.5, 0.5]);
  });
});
