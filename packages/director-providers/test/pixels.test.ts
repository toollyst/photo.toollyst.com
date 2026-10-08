import { describe, expect, test } from 'vitest';

import {
  contrastRatio,
  contrastUnder,
  luminance,
  palette,
  rgbOf,
  tone,
} from '../src/check/pixels';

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

describe('measuring pixels', () => {
  test('contrast as WCAG counts it', () => {
    const white = luminance(255, 255, 255);
    const black = luminance(0, 0, 0);
    expect(contrastRatio(white, black)).toBeCloseTo(21);
    expect(contrastRatio(black, white)).toBeCloseTo(21);
    expect(contrastRatio(white, luminance(118, 118, 118))).toBeCloseTo(4.54, 1);
    expect(rgbOf('#ff8000')).toEqual([255, 128, 0]);
    expect(rgbOf('transparent')).toBeNull();
  });

  test('the main colors, most first, and the tones', () => {
    const picture = split(100, 10, 0.75, [29, 53, 87], [255, 255, 255]);
    expect(palette(picture)).toEqual(['#1d3557 75%', '#ffffff 25%']);
    expect(tone(picture)).toEqual({
      mean: expect.any(Number),
      spread: expect.any(Number),
      dark: 0,
      bright: 25,
    });
    const clear = { width: 2, height: 1, data: new Uint8ClampedArray(8) };
    expect(tone(clear)).toMatchObject({ clear: 100 });
    expect(palette(clear)).toEqual([]);
  });

  test('how text reads on a part of the picture: most of it, and the middle', () => {
    const picture = split(100, 10, 0.5, [0, 0, 0], [255, 255, 255]);
    const white: [number, number, number] = [255, 255, 255];
    expect(
      contrastUnder(picture, { x: 0, y: 0, width: 0.4, height: 1 }, white),
    ).toEqual({ low: 21, median: 21 });
    // Mostly on white: most of it can't be read.
    expect(
      contrastUnder(picture, { x: 0.4, y: 0, width: 0.6, height: 1 }, white),
    ).toEqual({ low: 1, median: 1 });
  });
});
