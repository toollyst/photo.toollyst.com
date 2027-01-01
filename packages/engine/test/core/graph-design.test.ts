import { describe, expect, test } from 'vitest';

import {
  type DesignOptions,
  designFor,
  designPlaces,
  designsOf,
  type Stand,
} from '../../src/core/graph/graph-design';

const UP: Stand = {
  way: 'up',
  base: 100,
  tip: 30,
  from: 40,
  size: 10,
  per: 10,
};
const places = (stand: Stand, options: Partial<DesignOptions>, aspect = 1) =>
  designPlaces(
    stand,
    aspect,
    { fit: 'repeat', each: 0, at: 50, ...options },
    1,
  );
/** The box a copy lands in. */
const boxOf = ({ map }: ReturnType<typeof designPlaces>[number]) => {
  const [a, b] = [map(0, -0.5), map(1, 0.5)];
  return [a.x, a.y, b.x, b.y].map((v) => Math.round(v * 1000) / 1000);
};

describe('a picture in a graph’s column', () => {
  test('stacks: seven with two each is three and a half, the last one cut', () => {
    const made = places(UP, { each: 2 });
    expect(made.map(boxOf)).toEqual([
      [35, 80, 55, 100],
      [35, 60, 55, 80],
      [35, 40, 55, 60],
      [35, 20, 55, 40],
    ]);
    expect(made.map(({ within }) => within?.y)).toEqual([
      undefined,
      undefined,
      undefined,
      30,
    ]);
    expect(made[3].within?.height).toBeCloseTo(10);
  });

  test('as wide as the column when it isn’t said what one counts', () => {
    const made = places(UP, {}, 0.5);
    // Twice as tall as it is wide: 20 for a column 10 wide.
    expect(made).toHaveLength(4);
    expect(boxOf(made[0])).toEqual([40, 80, 50, 100]);
  });

  test('is stretched, or grown as a whole', () => {
    expect(places(UP, { fit: 'stretch' }).map(boxOf)).toEqual([
      [40, 30, 50, 100],
    ]);
    expect(places(UP, { fit: 'scale' }).map(boxOf)).toEqual([
      [10, 30, 80, 100],
    ]);
  });

  test('is pulled at one place, what is over and under it as it was', () => {
    const [{ map }] = places(UP, { fit: 'slide', at: 40 });
    const y = (v: number) => map(0.5, v).y;
    // Its foot, its head, and as far into each as it goes.
    expect(y(0.5)).toBeCloseTo(100);
    expect(y(0.2)).toBeCloseTo(97);
    expect(y(-0.5)).toBeCloseTo(30);
    expect(y(-0.2)).toBeCloseTo(33);
    // Shorter than it is, all of it is pressed together.
    const short = places({ ...UP, tip: 95 }, { fit: 'slide' });
    expect(short.map(boxOf)).toEqual([[40, 95, 50, 100]]);
  });

  test('stands upright in a bar, and hangs below zero', () => {
    const bar: Stand = { ...UP, way: 'across', base: 0, tip: 25 };
    const made = places(bar, {});
    expect(made.map(boxOf)).toEqual([
      [0, 40, 10, 50],
      [10, 40, 20, 50],
      [20, 40, 30, 50],
    ]);
    expect(made[2].within).toMatchObject({ x: 20, width: 5 });
    const [first] = places({ ...UP, tip: 120 }, { fit: 'stretch' });
    // Its foot is at the base still.
    expect(first.map(0.5, 0.5).y).toBe(100);
    expect(first.map(0.5, -0.5).y).toBe(120);
  });

  test('is one for all series, or one for each', () => {
    expect(designsOf('a; b;').map((id) => id)).toEqual(['a', 'b', '']);
    expect([0, 1, 5].map((i) => designFor(['a'], i))).toEqual(['a', 'a', 'a']);
    expect([0, 1, 2].map((i) => designFor(['a', 'b'], i))).toEqual([
      'a',
      'b',
      '',
    ]);
  });
});
