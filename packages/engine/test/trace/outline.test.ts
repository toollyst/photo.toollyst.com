import { describe, expect, it } from 'vitest';

import { maskOutline } from '../../src/trace/outline';

/** A mask, how much of each pixel is in as `at` says (0–1). */
function mask(
  width: number,
  height: number,
  at: (x: number, y: number) => number,
) {
  const data = new Uint8Array(width * height);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.round(255 * at(i % width, Math.floor(i / width)));
  }
  return { width, height, data };
}

/** A disc's edge soft by a pixel. */
const disc = (cx: number, cy: number, r: number) => (x: number, y: number) =>
  Math.min(1, Math.max(0, r + 0.5 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy)));

describe('a mask’s edge as a path', () => {
  it('lies where it is half in, 0–1 of the picture', () => {
    const [{ closed, points }] = maskOutline(mask(200, 100, disc(80, 50, 30)));
    expect(closed).toBe(true);
    expect(points).toHaveLength(4);
    for (const { x, y } of points) {
      expect(
        Math.abs(Math.hypot(x * 200 - 80, y * 100 - 50) - 30),
      ).toBeLessThan(0.2);
    }
  });

  it('has each part and each hole, ends at the picture’s edge, and no crumbs', () => {
    const [out, hole, apart] = [
      disc(60, 50, 30),
      disc(60, 50, 12),
      disc(200, 50, 25),
    ];
    const path = maskOutline(
      mask(200, 100, (x, y) =>
        x === 120 && y === 10
          ? 1
          : Math.max(out(x, y) - hole(x, y), apart(x, y)),
      ),
    );
    expect(path).toHaveLength(3);
    const right = Math.max(...path.flatMap((s) => s.points.map((p) => p.x)));
    expect(right).toBeCloseTo(1, 2);
  });

  it('is empty when nothing is in', () => {
    expect(maskOutline(mask(20, 10, () => 0))).toEqual([]);
  });

  it('finds the edge of a large mask on a smaller one, in the same place', () => {
    const [{ points }] = maskOutline(mask(4000, 1000, disc(2000, 500, 400)));
    for (const { x, y } of points) {
      expect(
        Math.abs(Math.hypot(x * 4000 - 2000, y * 1000 - 500) - 400),
      ).toBeLessThan(1.5);
    }
  });
});
