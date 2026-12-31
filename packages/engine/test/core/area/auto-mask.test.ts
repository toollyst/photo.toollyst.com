import { describe, expect, it } from 'vitest';

import { autoMaskWeights } from '../../../src/core/area/auto-mask';

const WIDTH = 60;
const HEIGHT = 20;

/**
 * Sky blue on the left, brick red from x 30, a slightly darker blue band at
 * x 10–14, and an island of the sky blue in the red at x 34–36, y 8–12.
 */
function picture() {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (y * WIDTH + x) * 4;
      const [r, g, b] =
        x >= 34 && x < 37 && y >= 8 && y < 13
          ? [100, 150, 210]
          : x >= 30
            ? [170, 60, 40]
            : x >= 10 && x < 15
              ? [90, 140, 200]
              : [100, 150, 210];
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

const BOX = { x: 0, y: 0, width: WIDTH, height: HEIGHT };
const at = (weights: Float32Array, x: number, y = 10) => weights[y * WIDTH + x];

describe('Auto Mask', () => {
  it('keeps what is like the color under the brush and stops at an edge', () => {
    // Along the middle, from the blue into the red, a 6 px brush.
    const weights = autoMaskWeights(picture(), BOX, [5, 10, 25, 10], 6);
    expect(at(weights, 5)).toBe(1);
    // The slightly darker band is like it.
    expect(at(weights, 12)).toBe(1);
    // Nothing past the brush.
    expect(at(weights, 5, 1)).toBe(0);
    // The red is not, though the brush reaches it.
    expect(at(weights, 30)).toBe(0);
  });

  it('takes in more the higher the tolerance, and once compares with where it began', () => {
    // The brush's middle stays on the blue and reaches into the band.
    const reach = (tolerance: number) =>
      autoMaskWeights(picture(), BOX, [3, 10, 7, 10], 6, tolerance);
    expect(at(reach(2), 5)).toBe(1);
    expect(at(reach(2), 12)).toBe(0);
    expect(at(reach(25), 12)).toBe(1);
    // Begun on the red, run into the blue: only the red is kept.
    const once = autoMaskWeights(picture(), BOX, [40, 10, 20, 10], 6, 25, true);
    expect(at(once, 40)).toBe(1);
    expect(at(once, 20)).toBe(0);
    // Once compares every pixel of the box, the caller keeps the brush's own.
    expect(at(once, 50, 1)).toBe(1);
  });

  it('contiguous keeps only what joins the brush’s path, not a like color past an edge', () => {
    // From the blue up to the red, the brush reaching across it to the island.
    const loose = autoMaskWeights(picture(), BOX, [20, 10, 28, 10], 10);
    expect(at(loose, 35)).toBe(1);
    const joined = autoMaskWeights(
      picture(),
      BOX,
      [20, 10, 28, 10],
      10,
      25,
      false,
      true,
    );
    expect(at(joined, 25)).toBe(1);
    expect(at(joined, 35)).toBe(0);
    // Once, too: what joins the path of like colors.
    const once = autoMaskWeights(
      picture(),
      BOX,
      [20, 10, 28, 10],
      10,
      25,
      true,
      true,
    );
    expect(at(once, 5)).toBe(1);
    expect(at(once, 35)).toBe(0);
  });
});
