import { describe, expect, it } from 'vitest';

import { tracePalette } from '../../src/trace/palette';
import { picture } from './picture';

describe('tracePalette', () => {
  const FLAT = picture(60, 40, (x, y) =>
    x < 30
      ? [255, 255, 255, 255]
      : y < 10
        ? [220, 20, 20, 255]
        : [20, 40, 220, 255],
  );

  it("is a flat picture's colors, most used first", () => {
    expect(tracePalette(FLAT, 6)).toEqual(['#ffffff', '#1428dc', '#dc1414']);
    expect(tracePalette(FLAT, 2)).toHaveLength(2);
  });

  it('is the same each time, and empty for a clear picture', () => {
    const noisy = picture(80, 80, (x, y) => [x * 3, y * 3, 128, 255], 20);
    expect(tracePalette(noisy, 8)).toEqual(tracePalette(noisy, 8));
    expect(tracePalette(noisy, 8)).toHaveLength(8);
    expect(
      tracePalette(
        picture(10, 10, () => [0, 0, 0, 0]),
        4,
      ),
    ).toEqual([]);
  });
});
