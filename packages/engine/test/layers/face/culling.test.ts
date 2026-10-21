import { describe, expect, it } from 'vitest';

import {
  cullReading,
  EYES_CLOSED,
  eyeOpenness,
  OUT_OF_FOCUS,
} from '../../../src/layers/face/culling';
import { faceParts } from '../../../src/layers/face/points';
import { FACE } from './drawn-face';

/** The drawn face with its lids nearly together. */
const CLOSED = FACE.map((n, i) => {
  // Its eyes: points 36–67 (after the outline's 36), y at odd places.
  const point = Math.floor(i / 2);
  if (point < 36 || point >= 68 || i % 2 === 0) return n;
  return 0.44 + (n - 0.44) * 0.1;
});

/** The error function, for a step blurred by a Gaussian. */
const erf = (x: number) => {
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t *
      Math.exp(-x * x);
  return x < 0 ? -y : y;
};

/**
 * Upright stripes 20 px wide on a `size` × `size` picture, their edges
 * blurred by a Gaussian of `sigma` px (0: sharp).
 */
function stripes(size: number, sigma: number) {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let x = 0; x < size; x++) {
    // Distance to the nearest edge, signed by which side.
    const into = (x % 40) - 20;
    const near = Math.abs(into) < 10 ? into : into < 0 ? into + 20 : into - 20;
    const dark = Math.abs(into) < 10;
    const d = Math.abs(dark ? 10 - Math.abs(into) : 10 - Math.abs(near));
    const side = sigma > 0 ? 0.5 + 0.5 * erf(d / (sigma * Math.SQRT2)) : 1;
    const light = dark ? 1 - side : side;
    const v = Math.round(30 + 200 * light);
    for (let y = 0; y < size; y++) {
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return data;
}

describe('assisted culling', () => {
  it('reads how open an eye is from its lids', () => {
    const open = faceParts(FACE, 1000, 1000);
    const closed = faceParts(CLOSED, 1000, 1000);
    if (!open || !closed) throw new Error('no face');
    expect(eyeOpenness(open.eyes[0])).toBeGreaterThan(0.3);
    expect(eyeOpenness(open.eyes[1])).toBeGreaterThan(0.3);
    expect(eyeOpenness(closed.eyes[0])).toBeLessThan(EYES_CLOSED);
    expect(eyeOpenness([])).toBe(0);
  });

  it('reads a photo’s faces, their eyes, and how sharp it is', () => {
    const size = 640;
    const sharp = cullReading(stripes(size, 0), size, size, [FACE, CLOSED]);
    expect(sharp.faces).toHaveLength(2);
    expect(sharp.faces[0].open).toBeGreaterThan(EYES_CLOSED);
    expect(sharp.faces[1].open).toBeLessThan(EYES_CLOSED);
    expect(sharp.faces[0].box).toEqual({
      x: 0.35,
      y: 0.3,
      width: 0.3,
      height: 0.4,
    });
    expect(sharp.blur).not.toBeNull();
    expect(sharp.blur as number).toBeLessThan(OUT_OF_FOCUS);
    expect(sharp.faces[0].blur as number).toBeLessThan(OUT_OF_FOCUS);

    // Blurred by 2 px at 640: 4 at the 1280 it is read as.
    const soft = cullReading(stripes(size, 2), size, size, [FACE]);
    expect(soft.blur as number).toBeGreaterThan(OUT_OF_FOCUS);
    expect(soft.blur as number).toBeCloseTo(4, 0);
    expect(soft.faces[0].blur as number).toBeGreaterThan(OUT_OF_FOCUS);
  });

  it('a flat photo has no edges to read', () => {
    const data = new Uint8ClampedArray(64 * 64 * 4).fill(200);
    expect(cullReading(data, 64, 64, [])).toEqual({ faces: [], blur: null });
  });
});
