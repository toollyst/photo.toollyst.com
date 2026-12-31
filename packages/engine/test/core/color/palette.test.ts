import { describe, expect, test } from 'vitest';

import { palette } from '../../../src/core/color/palette';

/** A picture `width` wide whose left part (a share) is one color, the rest another. */
function split(
  width: number,
  height: number,
  share: number,
  left: number[],
  right: number[],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      data.set(
        [...(x < width * share ? left : right), 255],
        (y * width + x) * 4,
      );
    }
  }
  return { width, height, data };
}

describe('palette', () => {
  test('the main colors, most first, with their share', () => {
    const picture = split(100, 10, 0.75, [29, 53, 87], [255, 255, 255]);
    expect(palette(picture)).toEqual([
      { color: '#1d3557', share: 0.75 },
      { color: '#ffffff', share: 0.25 },
    ]);
  });

  test('near colors count as one, at their average', () => {
    const picture = split(10, 1, 0.5, [32, 32, 32], [34, 34, 34]);
    expect(palette(picture)).toEqual([{ color: '#212121', share: 1 }]);
  });

  test('at most `count`, each at least 2%, none when all is clear', () => {
    const picture = split(100, 1, 0.99, [0, 0, 0], [255, 255, 255]);
    expect(palette(picture)).toEqual([{ color: '#000000', share: 0.99 }]);
    const two = split(10, 1, 0.5, [0, 0, 0], [255, 0, 0]);
    expect(palette(two, 1)).toHaveLength(1);
    const clear = { width: 2, height: 1, data: new Uint8ClampedArray(8) };
    expect(palette(clear)).toEqual([]);
  });
});
