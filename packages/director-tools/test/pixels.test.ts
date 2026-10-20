import { describe, expect, test } from 'vitest';

import {
  contrastRatio,
  contrastUnder,
  lightestPart,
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
    // Only what is inside a turned outline: a slanted line over the black,
    // its upright box reaching onto the white.
    expect(
      contrastUnder(picture, { x: 0, y: 0, width: 0.8, height: 1 }, white, [
        [
          [0, 0],
          [0.45, 0],
          [0.3, 1],
          [0, 1],
        ],
      ]),
    ).toEqual({ low: 21, median: 21 });
    // Letters on a path: only under each one, not the middle of their box
    // (white there).
    expect(
      contrastUnder(picture, { x: 0, y: 0, width: 1, height: 1 }, white, [
        [
          [0, 0],
          [0.1, 0],
          [0.1, 0.2],
          [0, 0.2],
        ],
        [
          [0.2, 0.8],
          [0.3, 0.8],
          [0.3, 1],
          [0.2, 1],
        ],
      ]),
    ).toEqual({ low: 21, median: 21 });
  });

  test('the lightest even part: a white to balance from, with its cast', () => {
    // A dark product on the left, a pinkish white background on the right,
    // and a blown-out highlight in its top right corner.
    const picture = split(64, 32, 0.5, [40, 40, 60], [245, 228, 234]);
    for (let y = 0; y < 4; y++) {
      for (let x = 60; x < 64; x++)
        picture.data.set([255, 255, 255], (y * 64 + x) * 4);
    }
    const part = lightestPart(picture);
    expect(part?.color).toBe('#f5e4ea');
    expect(part?.area.x).toBeGreaterThanOrEqual(0.5);
    expect(part?.area.width).toBeCloseTo(2 / 64, 3);
    // Nothing light, or nothing even: nothing to say.
    expect(
      lightestPart(split(64, 32, 0.5, [90, 90, 90], [120, 120, 120])),
    ).toBeNull();
    const noisy = split(64, 32, 1, [200, 200, 200], [0, 0, 0]);
    for (let i = 0; i < noisy.data.length; i += 8)
      noisy.data.set([150, 150, 150], i);
    expect(lightestPart(noisy)).toBeNull();
  });
});
