import { describe, expect, it } from 'vitest';

import { faceParts } from '../../../src/layers/face/points';
import { faceSize, skinArea } from '../../../src/layers/face/skin-mask';
import { FACE } from './drawn-face';

/** The skin mask of the drawn face on a `side` × `side` image, read at 0–1 of the image. */
function maskOn(side: number) {
  const parts = faceParts(FACE, side, side);
  if (!parts) throw new Error('no parts');
  const area = skinArea(parts, side, side);
  if (!area) throw new Error('no skin');
  return {
    area,
    at(x: number, y: number) {
      const { box, grid, mask } = area;
      const gx = Math.floor(((x * side - box.x) / box.width) * grid.width);
      const gy = Math.floor(((y * side - box.y) / box.height) * grid.height);
      if (gx < 0 || gy < 0 || gx >= grid.width || gy >= grid.height) return 0;
      return mask[gy * grid.width + gx];
    },
  };
}

describe('skinArea', () => {
  const { area, at } = maskOn(2000);

  it('is the skin inside the outline: the cheeks, forehead and chin', () => {
    const parts = faceParts(FACE, 2000, 2000);
    expect(parts && faceSize(parts)).toBeCloseTo(800);
    for (const [x, y] of [
      [0.42, 0.52],
      [0.58, 0.52],
      [0.5, 0.36],
      [0.5, 0.66],
    ]) {
      expect(at(x, y)).toBeGreaterThan(0.95);
    }
  });

  it('leaves out the eyes, brows, lips and nostrils, and past the outline', () => {
    for (const [x, y] of [
      [0.44, 0.44],
      [0.56, 0.44],
      [0.44, 0.41],
      [0.56, 0.41],
      [0.5, 0.6],
      [0.5, 0.535],
      [0.2, 0.5],
      [0.5, 0.29],
    ]) {
      expect(at(x, y)).toBe(0);
    }
  });

  it('fades in from the edges, wholly inside', () => {
    // Just inside the outline's side, the skin is only starting.
    const edge = at(0.355, 0.5);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(0.5);
  });

  it('keeps the face on a grid of its own size, the same on a smaller image', () => {
    expect(area.grid.height).toBeLessThan(area.box.height);
    const small = maskOn(800);
    expect(small.area.grid.width).toBe(small.area.box.width);
    for (const [x, y] of [
      [0.42, 0.52],
      [0.44, 0.44],
      [0.355, 0.5],
    ]) {
      expect(Math.abs(small.at(x, y) - at(x, y))).toBeLessThan(0.15);
    }
  });

  it('has no skin for a face too small or off the image', () => {
    const tiny = faceParts(FACE, 10, 10);
    expect(tiny && skinArea(tiny, 10, 10)).toBeNull();
    const parts = faceParts(
      FACE.map((n) => n + 3),
      100,
      100,
    );
    expect(parts && skinArea(parts, 100, 100)).toBeNull();
  });
});
