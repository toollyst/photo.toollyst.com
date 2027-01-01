import { describe, expect, test } from 'vitest';

import { touchables, touchNear } from '../../src/core/path/path-touch';
import { ellipsePath, rectPath } from '../../src/svg/import/geometry';

const circle = touchables(ellipsePath(500, 500, 200, 200));
const angle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  (Math.acos(
    (a.x * b.x + a.y * b.y) / Math.hypot(a.x, a.y) / Math.hypot(b.x, b.y),
  ) *
    180) /
  Math.PI;

describe('a line that meets a path', () => {
  test('touches a circle where it is square to the radius', () => {
    const from = { x: 50, y: 500 };
    // Where it does: 450 away, 200 round.
    const turn = Math.acos(200 / 450);
    const near = {
      x: 500 - 200 * Math.cos(turn) + 3,
      y: 500 - 200 * Math.sin(turn) - 4,
    };
    const at = touchNear(from, near, circle, 8);
    expect(at?.how).toBe('tangent');
    if (!at) return;
    const line = { x: at.x - from.x, y: at.y - from.y };
    const radius = { x: at.x - 500, y: at.y - 500 };
    expect(Math.abs(angle(line, radius) - 90)).toBeLessThan(0.1);
  });

  test('stands square to a curve, and to a straight side', () => {
    const at = touchNear({ x: 900, y: 200 }, { x: 665, y: 374 }, circle, 12);
    expect(at?.how).toBe('square');
    if (at) {
      // Through the middle.
      const out = { x: at.x - 500, y: at.y - 500 };
      expect(angle(out, { x: 400, y: -300 })).toBeLessThan(0.1);
    }
    const side = touchables(rectPath(100, 100, 300, 300, 0, 0));
    expect(touchNear({ x: 250, y: 900 }, { x: 252, y: 396 }, side, 8)).toEqual({
      x: 250,
      y: 400,
      how: 'square',
    });
  });

  test('is nowhere too far from the hand, nor where the line begins', () => {
    expect(
      touchNear({ x: 50, y: 500 }, { x: 500, y: 500 }, circle, 8),
    ).toBeNull();
    expect(
      touchNear({ x: 300, y: 500 }, { x: 301, y: 500 }, circle, 8),
    ).toBeNull();
  });
});
