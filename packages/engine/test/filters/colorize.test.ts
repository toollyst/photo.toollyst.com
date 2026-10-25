import { describe, expect, it } from 'vitest';

import {
  COLORIZE_SIDE,
  type ColorizeSettings,
  colorizeInput,
  colorizeIsSlow,
  colorizePixels,
  colorizesNothing,
} from '../../src/filters/colorize';
import type { Pixels } from '../../src/retouch/pixels';

const SIDE = COLORIZE_SIDE;
const PLANE = SIDE * SIDE;

const NONE: ColorizeSettings = {
  auto: false,
  points: [],
  saturation: 0,
  cyanRed: 0,
  magentaGreen: 0,
  yellowBlue: 0,
  artifacts: 0,
};

/** A picture of one color, or of `paint(x, y)`. */
function picture(
  width: number,
  height: number,
  paint: (x: number, y: number) => [number, number, number],
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      data.set([...paint(x, y), 255], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const at = ({ data, width }: Pixels, x: number, y: number) =>
  Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));

/** The model's answer: the same a and b everywhere. */
const flat = (a: number, b: number) => {
  const ab = new Float32Array(2 * PLANE);
  ab.fill(a, 0, PLANE);
  ab.fill(b, PLANE);
  return ab;
};

describe('colorizeInput', () => {
  it('gives the model the picture’s lightness alone, gray, at 512 × 512', () => {
    // Pure red and a gray of the same luminance read the same.
    const red = colorizeInput(picture(40, 20, () => [255, 0, 0]));
    expect(red.length).toBe(3 * PLANE);
    expect(red[0]).toBeCloseTo(red[PLANE]);
    expect(red[0]).toBeCloseTo(red[2 * PLANE]);
    // sRGB red's luminance is 0.2126: gray 127 or so.
    expect(red[0] * 255).toBeCloseTo(127, -0.5);
    // Halves of a picture stay where they were, squeezed to a square.
    const halves = colorizeInput(
      picture(100, 30, (x) => (x < 50 ? [0, 0, 0] : [255, 255, 255])),
    );
    expect(halves[10 * SIDE + 100]).toBe(0);
    expect(halves[10 * SIDE + 400]).toBe(1);
  });
});

describe('colorizePixels', () => {
  const gray = picture(8, 6, () => [128, 128, 128]);

  it('colors a gray picture with the model’s colors, its lightness kept', () => {
    const colored = colorizePixels(gray, flat(40, 30), {
      ...NONE,
      auto: true,
    });
    const [r, g, b, alpha] = at(colored, 3, 3);
    expect(r).toBeGreaterThan(g + 40);
    expect(g).toBeGreaterThan(b - 10);
    expect(alpha).toBe(255);
    // As light as it was: its luminance under a level apart.
    const lum = (v: number) => ((v / 255 + 0.055) / 1.055) ** 2.4;
    const y = 0.2126 * lum(r) + 0.7152 * lum(g) + 0.0722 * lum(b);
    expect(y).toBeCloseTo(lum(128), 2);
  });

  it('leaves a picture as it is when nothing is asked, and its own colors off the model', () => {
    const photo = picture(6, 4, (x) => [200, 40 + x * 20, 90]);
    expect(colorizesNothing(NONE)).toBe(true);
    const same = colorizePixels(photo, null, NONE);
    for (let i = 0; i < photo.data.length; i++) {
      expect(Math.abs(same.data[i] - photo.data[i])).toBeLessThanOrEqual(1);
    }
    // Saturation −50 is gray.
    const grayed = colorizePixels(photo, null, { ...NONE, saturation: -50 });
    const [r, g, b] = at(grayed, 2, 2);
    expect(Math.abs(r - g)).toBeLessThanOrEqual(1);
    expect(Math.abs(g - b)).toBeLessThanOrEqual(1);
  });

  it('moves the colors toward each slider’s second color', () => {
    const red = at(colorizePixels(gray, null, { ...NONE, cyanRed: 50 }), 1, 1);
    expect(red[0]).toBeGreaterThan(red[1] + 30);
    const cyan = at(
      colorizePixels(gray, null, { ...NONE, cyanRed: -50 }),
      1,
      1,
    );
    expect(cyan[0]).toBeLessThan(cyan[1] - 20);
    const blue = at(
      colorizePixels(gray, null, { ...NONE, yellowBlue: 50 }),
      1,
      1,
    );
    expect(blue[2]).toBeGreaterThan(blue[0] + 30);
  });

  it('colors by a focal point what is near it and of a like tone', () => {
    // Left half dark, right half light; a red point in the left half.
    const halves = picture(200, 100, (x) =>
      x < 100 ? [60, 60, 60] : [220, 220, 220],
    );
    const colored = colorizePixels(halves, null, {
      ...NONE,
      points: [{ x: 0.25, y: 0.5, color: '#ff0000', spread: 60 }],
    });
    const near = at(colored, 50, 50);
    expect(near[0]).toBeGreaterThan(near[1] + 20);
    // As near across the edge, but much lighter: left gray.
    const across = at(colored, 110, 50);
    expect(Math.abs(across[0] - across[1])).toBeLessThan(4);
    // Far within its tone, the color fades.
    const small = colorizePixels(halves, null, {
      ...NONE,
      points: [{ x: 0.25, y: 0.5, color: '#ff0000', spread: 5 }],
    });
    const far = at(small, 5, 5);
    expect(Math.abs(far[0] - far[1])).toBeLessThan(4);
  });

  it('smooths the model’s blotches as far as asked', () => {
    // One blotch of red in an otherwise colorless answer.
    const ab = new Float32Array(2 * PLANE);
    for (let y = 250; y < 262; y++) {
      for (let x = 250; x < 262; x++) ab[y * SIDE + x] = 60;
    }
    const big = picture(SIDE, SIDE, () => [128, 128, 128]);
    const sharp = at(
      colorizePixels(big, ab, { ...NONE, auto: true }),
      256,
      256,
    );
    const smooth = at(
      colorizePixels(big, ab, { ...NONE, auto: true, artifacts: 100 }),
      256,
      256,
    );
    expect(sharp[0] - sharp[1]).toBeGreaterThan(smooth[0] - smooth[1] + 10);
  });
});

describe('many focal points', () => {
  it('says when they take a while: every point weighs on every cell', () => {
    const point = { x: 0.5, y: 0.5, color: '#ff0000', spread: 50 };
    expect(colorizeIsSlow([point, point])).toBe(false);
    expect(colorizeIsSlow(Array.from({ length: 500 }, () => point))).toBe(true);
  });
});
