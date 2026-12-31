import { describe, expect, it } from 'vitest';

import { maskBounds } from '../../../src/core/area/mask-bounds';

describe('maskBounds', () => {
  it('finds what a mask covers', () => {
    const alpha = new Uint8ClampedArray(10 * 8 * 4);
    for (const [x, y] of [
      [3, 2],
      [6, 5],
    ]) {
      alpha[(y * 10 + x) * 4 + 3] = 255;
    }
    expect(maskBounds(alpha, 10, 8)).toEqual({
      x: 3,
      y: 2,
      width: 4,
      height: 4,
    });
    expect(maskBounds(new Uint8ClampedArray(10 * 8 * 4), 10, 8)).toBeNull();
  });
});
