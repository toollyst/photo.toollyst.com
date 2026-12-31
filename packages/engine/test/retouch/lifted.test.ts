import { describe, expect, it } from 'vitest';

import { applyAffine } from '../../src/core/place/affine';
import {
  boxThrough,
  lightOf,
  litIn,
  onScreenAffine,
  withRound,
} from '../../src/retouch/lifted';
import { landingOf } from '../../src/retouch/patch-area';

/* What a hand lifts off the photo, as it follows the hand (docs/build/items/S-29.md). */

describe('where it goes on the screen', () => {
  it('is where the photo’s pixel goes, wherever the photo lies', () => {
    const view = { left: 31.5, top: -12, scaleX: 0.4, scaleY: 0.41 };
    const go = landingOf(
      { scaleX: -60, scaleY: 140, turn: 25 },
      [300, 200],
      [80, -35],
    );
    const on = onScreenAffine(go, view);
    const seen = ([x, y]: [number, number]) => [
      view.left + x * view.scaleX,
      view.top + y * view.scaleY,
    ];
    for (const [x, y] of [
      [0, 0],
      [300, 200],
      [512, 77],
    ]) {
      const [ax, ay] = seen(applyAffine(go, x, y));
      const [sx, sy] = seen([x, y]);
      const [bx, by] = applyAffine(on, sx, sy);
      expect(bx).toBeCloseTo(ax, 6);
      expect(by).toBeCloseTo(ay, 6);
    }
    // About the middle, moved by whole pixels.
    const [mx, my] = applyAffine(go, 300, 200);
    expect(mx).toBeCloseTo(380, 6);
    expect(my).toBeCloseTo(165, 6);
  });

  it('is in the box round all its corners', () => {
    const go = landingOf({ turn: 45 }, [50, 50], [0, 0]);
    const box = boxThrough(go, { x: 0, y: 0, width: 100, height: 100 });
    expect(box.x).toBeCloseTo(50 - 50 * Math.SQRT2, 6);
    expect(box.width).toBeCloseTo(100 * Math.SQRT2, 6);
  });
});

describe('its light', () => {
  const [W, H] = [40, 30];
  const picture = (at: (x: number, y: number) => number[]) =>
    Uint8ClampedArray.from(
      Array.from({ length: W * H }, (_, i) =>
        at(i % W, Math.floor(i / W)),
      ).flat(),
    );
  const mask = picture((x, y) => [
    0,
    0,
    0,
    Math.hypot(x - 20, y - 15) < 10 ? 255 : 0,
  ]);
  const source = picture(() => [100, 100, 100, 255]);
  const target = picture((x) => [100 + 2 * x, 60, 100, 255]);
  const by = (
    { data }: ReturnType<typeof lightOf>,
    x: number,
    y: number,
    c: number,
  ) => data[(y * W + x) * 4 + c];

  it('goes to what is round it, as far as asked', () => {
    const whole = lightOf({ target, source, mask }, W, H, 1);
    expect(by(whole, 20, 15, 0)).toBeCloseTo(40, -0.5);
    expect(by(whole, 20, 15, 1)).toBeCloseTo(-40, -0.5);
    expect(by(whole, 20, 15, 2)).toBeCloseTo(0, 3);
    const half = lightOf({ target, source, mask }, W, H, 0.5);
    expect(by(half, 20, 15, 1)).toBeCloseTo(-20, -0.5);
  });

  it('isn’t told by what is about to be filled', () => {
    // The left of it lies on where it was, which is another color still.
    const spoiled = picture((x) =>
      x < 14 ? [250, 250, 250, 255] : [100, 60, 100, 255],
    );
    const unknown = picture((x) => [0, 0, 0, x < 14 ? 255 : 0]);
    const told = lightOf({ target: spoiled, source, mask }, W, H, 1);
    const not = lightOf({ target: spoiled, source, mask, unknown }, W, H, 1);
    expect(by(told, 13, 15, 0)).toBeGreaterThan(60);
    expect(Math.abs(by(not, 14, 15, 0))).toBeLessThan(6);
    expect(by(not, 20, 15, 1)).toBeCloseTo(-40, -1);
  });

  it('is laid on its pixels smoothly, none past black or white, and what is clear stays clear', () => {
    // Two cells across: 0 to 60 more, and half of the pixels clear.
    const light = {
      width: 2,
      height: 1,
      data: Float32Array.from([0, -300, 300, 0, 60, -300, 300, 0]),
    };
    const photo = {
      x: 10,
      y: 5,
      width: 40,
      height: 2,
      data: Uint8ClampedArray.from({ length: 40 * 2 * 4 }, (_, i) =>
        i % 4 < 3 ? 100 : i < 160 ? 200 : 0,
      ),
    };
    const part = { x: 0, y: 5, width: 60, height: 3 };
    const out = litIn(
      photo,
      light,
      { x: 10, y: 0, width: 40, height: 9 },
      part,
    );
    const at = (x: number, y: number) => [
      ...out.slice(((y - 5) * 60 + x) * 4, ((y - 5) * 60 + x) * 4 + 4),
    ];
    // A cell's middle is its own, and between two it goes straight.
    expect(at(10, 5)).toEqual([100, 0, 255, 200]);
    expect(at(49, 5)).toEqual([160, 0, 255, 200]);
    expect(at(29, 5)[0]).toBeCloseTo(130, -0.7);
    expect(at(24, 5)[0]).toBeLessThan(at(25, 5)[0] + 1);
    expect(at(20, 6)).toEqual([0, 0, 0, 0]);
    expect(at(5, 5)).toEqual([0, 0, 0, 0]);
    expect(at(20, 7)).toEqual([0, 0, 0, 0]);
  });

  it('is told by some of what is round its box', () => {
    const box = withRound({ x: 10, y: 20, width: 90, height: 30 });
    expect(box.x).toBeLessThan(10 - 2);
    expect(box.height).toBeGreaterThan(30 + 4);
  });
});
