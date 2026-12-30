import type { Rect } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  snapPlacement,
  snapSize,
} from '../../src/features/canvas-handles/lib/snap';

const IMAGE = { width: 1000, height: 500 };
/** Another thing whose left is at 700 px and top at 300. */
const SCENE = {
  canvas: IMAGE,
  objects: [{ x: 700, y: 300, width: 100, height: 100 }],
};
const px = ({ x, y, width, height }: Rect) =>
  [x * 1000, y * 500, width * 1000, height * 500].map((n) => Math.round(n));

describe('a box sized by hand', () => {
  const box = { x: 0.2, y: 0.2, width: 0.496, height: 0.394 };
  const whole = { keep: false, centered: false };

  it('lands the sides that are pulled, the others staying', () => {
    // Its right at 696, its bottom at 297.
    const { rect, marks } = snapSize(box, [1, 1], whole, SCENE, IMAGE, 1);
    expect(px(rect)).toEqual([200, 100, 500, 200]);
    expect(marks.lines.map(({ at }) => at)).toEqual([700, 300]);
    const right = snapSize(box, [1, 0], whole, SCENE, IMAGE, 1);
    expect(px(right.rect)).toEqual([200, 100, 500, 197]);
  });

  it('keeps its shape by the nearer side, and its middle', () => {
    const kept = snapSize(
      box,
      [1, 1],
      { keep: true, centered: false },
      SCENE,
      IMAGE,
      1,
    );
    expect(kept.rect.height * 500).toBeCloseTo(200, 6);
    expect(kept.rect.width / kept.rect.height).toBeCloseTo(0.496 / 0.394, 9);
    expect(kept.marks.lines).toHaveLength(1);
    const middle = snapSize(
      box,
      [1, 0],
      { keep: false, centered: true },
      SCENE,
      IMAGE,
      1,
    );
    expect(px(middle.rect)).toEqual([196, 100, 504, 197]);
  });

  it('is as it is far from all, or zoomed in', () => {
    const far = { ...box, width: 0.4, height: 0.3 };
    expect(snapSize(far, [1, 1], whole, SCENE, IMAGE, 1).rect).toEqual(far);
    expect(px(snapSize(box, [1, 1], whole, SCENE, IMAGE, 3).rect)).toEqual([
      200, 100, 496, 197,
    ]);
  });
});

it('a turned box moved lands by what shows of it', () => {
  // 100 px square turned 45°: 141.4 px across.
  const placement = { x: 0.024, y: 0.4, width: 0.1, height: 0.2, rotation: 45 };
  const { placement: landed } = snapPlacement(
    placement,
    { canvas: IMAGE },
    IMAGE,
    1,
  );
  expect(landed.x * 1000).toBeCloseTo((Math.SQRT2 * 100) / 2 - 50, 6);
  expect(landed.y).toBe(0.4);
});
