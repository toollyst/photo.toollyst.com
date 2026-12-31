import { describe, expect, it } from 'vitest';

import { maskBand } from '../../../src/core/area/mask-bounds';

/** Rows of a mask, RGBA, with some alphas. */
const rows = (...at: [x: number, y: number, alpha: number][]) => {
  const data = new Uint8ClampedArray(10 * 8 * 4);
  for (const [x, y, alpha] of at) data[(y * 10 + x) * 4 + 3] = alpha;
  return data;
};

describe('maskBand', () => {
  it('finds what a mask covers, and how much of it', () => {
    expect(maskBand(rows([3, 2, 255], [6, 5, 9]), 10, 8, 4)).toEqual({
      bounds: { x: 3, y: 2, width: 4, height: 4 },
      filled: 2,
      empty: false,
    });
    expect(maskBand(rows(), 10, 8, 4)).toEqual({
      bounds: null,
      filled: 0,
      empty: true,
    });
  });

  it('counts the faintest as something, though it has no box and fills nothing', () => {
    expect(maskBand(rows([4, 4, 1], [1, 7, 8]), 10, 8, 4)).toEqual({
      bounds: null,
      filled: 1,
      empty: false,
    });
  });

  it('reads a mask that is its alphas alone the same', () => {
    const data = rows([3, 2, 255], [6, 5, 9], [0, 7, 3]);
    const alphas = data.filter((_, i) => i % 4 === 3);
    const [out, alone] = [new Float32Array(80), new Float32Array(80)];
    expect(maskBand(alphas, 10, 8, 4, alone, 1)).toEqual(
      maskBand(data, 10, 8, 4, out),
    );
    expect(alone).toEqual(out);
  });

  it('gives each alpha as the float a file has', () => {
    const out = new Float32Array(80);
    maskBand(rows([0, 0, 255], [9, 7, 51]), 10, 8, 4, out);
    expect(out[0]).toBe(1);
    expect(out[79]).toBe(Math.fround(51 / 255));
    expect(out.filter((share) => share).length).toBe(2);
  });
});
