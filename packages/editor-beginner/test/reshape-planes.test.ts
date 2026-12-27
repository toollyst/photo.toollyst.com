import { describe, expect, it } from 'vitest';

import {
  drawnPlane,
  isPlane,
  layCorner,
  moveCorner,
  type Planes,
  type Quad,
  withoutPlane,
} from '../src/features/reshape-tools/model/planes';

/* Planes laid by hand along walls that meet (docs/build/items/S-31.md). */

const quad = (...points: number[]): Quad =>
  [0, 2, 4, 6].map((i) => ({ x: points[i], y: points[i + 1] }));
const LEFT = quad(0.2, 0.3, 0.5, 0.2, 0.48, 0.8, 0.22, 0.7);
const far = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y) * 1000;

describe('planes laid by hand', () => {
  it('drawn beside another, one has its side, whichever way it was drawn', () => {
    const [, top, low] = LEFT;
    const right = drawnPlane(
      [LEFT],
      { x: 0.52, y: 0.25 },
      { x: 0.8, y: 0.7 },
      36,
      far,
    );
    expect(right[0]).toEqual(top);
    expect(right[3]).toEqual(low);
    expect(right[1]).toEqual({ x: 0.8, y: 0.25 });
    // From the far side to it, too.
    const back = drawnPlane(
      [LEFT],
      { x: 0.8, y: 0.3 },
      { x: 0.51, y: 0.75 },
      36,
      far,
    );
    expect(back[0]).toEqual(top);
    expect(back[3]).toEqual(low);
    // Away from it, or over it, one of its own.
    for (const [x, y] of [
      [0.6, 0.3],
      [0.52, 0.85],
    ]) {
      const alone = drawnPlane([LEFT], { x, y }, { x: 0.8, y: 0.95 }, 36, far);
      expect(alone).toEqual(quad(x, y, 0.8, y, 0.8, 0.95, x, 0.95));
    }
  });

  const [, top, low] = LEFT;
  const RIGHT: Quad = [top, { x: 0.8, y: 0.3 }, { x: 0.78, y: 0.7 }, low];
  const both: Planes = { laid: [LEFT, RIGHT], moved: [LEFT, RIGHT] };

  it('a corner two share moves with both', () => {
    const to = { x: 0.45, y: 0.25 };
    const { laid, moved } = moveCorner(both, { plane: 0, corner: 1 }, to);
    expect(laid).toBe(both.laid);
    expect(moved[0][1]).toEqual(to);
    expect(moved[1][0]).toEqual(to);
    expect(moved[1][1]).toEqual(RIGHT[1]);
    // Laid elsewhere, where it went goes as far along.
    const again = layCorner(
      { laid, moved },
      { plane: 1, corner: 0 },
      {
        x: top.x + 0.01,
        y: top.y,
      },
    );
    expect(again.laid[0][1]).toEqual({ x: top.x + 0.01, y: top.y });
    expect(again.moved[0][1].x).toBeCloseTo(0.46, 9);
  });

  it('is no plane once it is inside out or dented', () => {
    expect(isPlane(LEFT)).toBe(true);
    expect(isPlane([LEFT[1], LEFT[0], LEFT[3], LEFT[2]])).toBe(false);
    expect(isPlane(quad(0, 0, 1, 0, 0.3, 0.3, 0, 1))).toBe(false);
  });

  it('goes on without one taken out', () => {
    const { laid, moved } = withoutPlane(both, 0);
    expect(laid).toEqual([RIGHT]);
    expect(moved).toEqual([RIGHT]);
  });
});
