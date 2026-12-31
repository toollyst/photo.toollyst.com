import { describe, expect, it } from 'vitest';
import {
  copiedBox,
  slicedBox,
  slicedScale,
  uprightBox,
} from '../../../src/core/area/copy-box';
import {
  applyAffine,
  invertAffine,
  multiplyAffine,
} from '../../../src/core/place/affine';
import {
  FULL_PLACEMENT,
  placementAffine,
} from '../../../src/core/place/placement';
import type { Placement } from '../../../src/core/types';

const IMAGE = { width: 1200, height: 800 };
const box = (
  x: number,
  y: number,
  width: number,
  height: number,
  more: Partial<Placement> = {},
): Placement => ({ x, y, width, height, rotation: 0, ...more });

/** Where the box draws a pixel of the picture put in it. */
const through = (whole: Placement, x: number, y: number) =>
  applyAffine(placementAffine(whole, IMAGE), x / IMAGE.width, y / IMAGE.height);

describe('copiedBox', () => {
  it('lands what is in the original’s box in the copy’s, turned, slanted or mirrored as either is', () => {
    const source = box(0.1, 0.2, 0.2, 0.3, { rotation: 30, skewX: 10 });
    const placement = box(0.5, 0.4, 0.4, 0.2, { rotation: -50, flipX: true });
    const whole = copiedBox(placement, source, IMAGE);
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [0.3, 0.8],
      // Past its box, as far past the copy's.
      [-0.2, 1.4],
    ]) {
      const from = applyAffine(placementAffine(source, IMAGE), u, v);
      const to = applyAffine(placementAffine(placement, IMAGE), u, v);
      const [x, y] = through(whole as Placement, ...from);
      expect(x).toBeCloseTo(to[0], 5);
      expect(y).toBeCloseTo(to[1], 5);
    }
  });

  it('is the copy’s own box when it has no original’s, and none when it is bent', () => {
    const placement = box(0.1, 0.1, 0.5, 0.5);
    expect(copiedBox(placement, FULL_PLACEMENT, IMAGE)).toBe(placement);
    const bent = { ...placement, corners: [0, 0, 1, 0.2, 1, 1, 0, 1] };
    expect(copiedBox(bent, box(0, 0, 0.5, 0.5), IMAGE)).toBeNull();
  });
});

describe('uprightBox', () => {
  it('turns what is in a box upright on a picture its size, with room around', () => {
    const source = box(0.1, 0.2, 0.25, 0.25, { rotation: 90 });
    const made = uprightBox(source, IMAGE, 0.1);
    expect(made?.size).toEqual({ width: 300 + 60, height: 200 + 60 });
    const to = multiplyAffine(
      placementAffine(made?.box as Placement, made?.size as typeof IMAGE),
      invertAffine(placementAffine(FULL_PLACEMENT, IMAGE)) as never,
    );
    const corner = applyAffine(placementAffine(source, IMAGE), 0, 0);
    const [x, y] = applyAffine(to, ...corner);
    expect([x, y].map(Math.round)).toEqual([30, 30]);
  });
});

describe('slicedScale and slicedBox', () => {
  it('stretch what is between, the room past the box as it was', () => {
    const source = box(0, 0, 0.25, 0.25);
    const upright = uprightBox(source, IMAGE, 0.1);
    if (!upright) throw new Error('no picture');
    // Drawn 4 px past its box on every side: an outline.
    const part = { x: 26, y: 26, width: 308, height: 208 };
    const placement = box(0.25, 0.25, 0.5, 0.25);
    const scale = slicedScale(part, upright, placement, IMAGE);
    expect(part.width * scale.x).toBeCloseTo(608, 6);
    expect(scale.y).toBeCloseTo(1, 6);
    const whole = slicedBox(part, scale, upright, placement, IMAGE);
    const at = (x: number, y: number) =>
      applyAffine(
        placementAffine(whole as Placement, IMAGE),
        (x * scale.x) / (upright.size.width * scale.x),
        (y * scale.y) / (upright.size.height * scale.y),
      ).map((n) => Math.round(n * 100) / 100);
    expect(at(part.x, part.y)).toEqual([296, 196]);
    expect(at(part.x + part.width, part.y + part.height)).toEqual([904, 404]);
  });
});
