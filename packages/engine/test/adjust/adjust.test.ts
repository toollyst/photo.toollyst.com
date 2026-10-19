import { describe, expect, it } from 'vitest';

import {
  blackWhite,
  channelMixer,
  DEFAULT_GRAY_WEIGHTS,
  grayOf,
  PHOTO_FILTERS,
  photoFilter,
} from '../../src/adjust/channels';
import { balanceWeights, colorBalance } from '../../src/adjust/color-balance';
import {
  selectiveColor,
  selectiveWeights,
} from '../../src/adjust/selective-color';
import { gradientMap, posterize, threshold } from '../../src/adjust/tones';

const pixels = (...colors: [number, number, number][]) =>
  Uint8ClampedArray.from(colors.flatMap((rgb) => [...rgb, 255]));
const rgbAt = (data: Uint8ClampedArray, i: number) => [
  data[i * 4],
  data[i * 4 + 1],
  data[i * 4 + 2],
];
const zero = { red: 0, green: 0, blue: 0 };

describe('posterize', () => {
  it('leaves only the levels asked for in each channel', () => {
    const data = pixels([0, 100, 200], [255, 60, 130]);
    posterize(data, 2);
    expect(rgbAt(data, 0)).toEqual([0, 0, 255]);
    expect(rgbAt(data, 1)).toEqual([255, 0, 255]);
    const four = pixels([90, 170, 40]);
    posterize(four, 4);
    expect(rgbAt(four, 0)).toEqual([85, 170, 43].map((v) => v - (v % 85)));
  });
});

describe('threshold', () => {
  it('makes black or white by brightness, and keeps alpha', () => {
    const data = Uint8ClampedArray.from([200, 200, 200, 80, 40, 40, 40, 255]);
    threshold(data, 128);
    expect([...data]).toEqual([255, 255, 255, 80, 0, 0, 0, 255]);
  });
});

describe('gradientMap', () => {
  it('colors each brightness from the gradient, darkest from its start', () => {
    const colors = new Uint8ClampedArray(256 * 3);
    for (let v = 0; v < 256; v++) colors.set([v, 0, 255 - v], v * 3);
    const data = pixels([0, 0, 0], [255, 255, 255]);
    gradientMap(data, colors);
    expect(rgbAt(data, 0)).toEqual([0, 0, 255]);
    expect(rgbAt(data, 1)).toEqual([255, 0, 0]);
  });
});

describe('colorBalance', () => {
  it('weighs shadows, midtones and highlights by lightness', () => {
    const [darkS, darkM, darkH] = balanceWeights(0.05);
    expect(darkS).toBeGreaterThan(darkM);
    expect(darkH).toBe(0);
    const [, midM] = balanceWeights(0.5);
    expect(midM).toBeCloseTo(0.7, 5);
    const [brightS, , brightH] = balanceWeights(0.95);
    expect(brightH).toBeGreaterThan(0);
    expect(brightS).toBe(0);
  });

  it('pushes the midtones toward red and leaves black alone', () => {
    const data = pixels([128, 128, 128], [0, 0, 0]);
    colorBalance(data, {
      shadows: zero,
      midtones: { red: 50, green: 0, blue: 0 },
      highlights: zero,
      preserveLuminosity: false,
    });
    const [r, g, b] = rgbAt(data, 0);
    expect(r).toBeGreaterThan(200);
    expect(g).toBe(128);
    expect(b).toBe(128);
    expect(rgbAt(data, 1)).toEqual([0, 0, 0]);
  });

  it('keeps lightness when asked', () => {
    const data = pixels([128, 128, 128]);
    colorBalance(data, {
      shadows: zero,
      midtones: { red: 0, green: 0, blue: 60 },
      highlights: zero,
      preserveLuminosity: true,
    });
    const [r, g, b] = rgbAt(data, 0);
    expect(b).toBeGreaterThan(r);
    expect((Math.max(r, g, b) + Math.min(r, g, b)) / 2).toBeCloseTo(128, -1);
  });
});

describe('channelMixer', () => {
  it('mixes each output from the channels, and makes one gray in monochrome', () => {
    const row = (red: number, green: number, blue: number, constant = 0) => ({
      red,
      green,
      blue,
      constant,
    });
    const swap = pixels([200, 50, 10]);
    channelMixer(swap, {
      red: row(0, 0, 100),
      green: row(0, 100, 0),
      blue: row(100, 0, 0),
      monochrome: false,
    });
    expect(rgbAt(swap, 0)).toEqual([10, 50, 200]);
    const mono = pixels([200, 100, 0]);
    channelMixer(mono, {
      red: row(50, 50, 0, 10),
      green: row(0, 100, 0),
      blue: row(0, 0, 100),
      monochrome: true,
    });
    const v = 150 + 25.5;
    expect(rgbAt(mono, 0)).toEqual([v, v, v].map(Math.round));
  });
});

describe('blackWhite', () => {
  it('weighs primaries and secondaries as Photoshop does', () => {
    expect(grayOf(255, 0, 0, DEFAULT_GRAY_WEIGHTS)).toBeCloseTo(102, 0);
    expect(grayOf(255, 255, 0, DEFAULT_GRAY_WEIGHTS)).toBeCloseTo(153, 0);
    expect(grayOf(0, 0, 255, DEFAULT_GRAY_WEIGHTS)).toBeCloseTo(51, 0);
    expect(grayOf(90, 90, 90, DEFAULT_GRAY_WEIGHTS)).toBe(90);
  });

  it('tints the midtones and leaves black and white', () => {
    const data = pixels([128, 128, 128], [255, 255, 255], [0, 0, 0]);
    blackWhite(data, DEFAULT_GRAY_WEIGHTS, { hue: 35, saturation: 50 });
    const [r, , b] = rgbAt(data, 0);
    expect(r).toBeGreaterThan(b);
    expect(rgbAt(data, 1)).toEqual([255, 255, 255]);
    expect(rgbAt(data, 2)).toEqual([0, 0, 0]);
  });
});

describe('photoFilter', () => {
  it('warms a gray and keeps its brightness when asked', () => {
    const data = pixels([128, 128, 128]);
    photoFilter(data, PHOTO_FILTERS['warming-85'], 25, true);
    const [r, g, b] = rgbAt(data, 0);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(115);
    const off = pixels([128, 128, 128]);
    photoFilter(off, PHOTO_FILTERS.cyan, 0, true);
    expect(rgbAt(off, 0)).toEqual([128, 128, 128]);
  });
});

describe('selectiveColor', () => {
  it('finds which colors a pixel holds', () => {
    const red = selectiveWeights(1, 0, 0);
    expect(red.reds).toBe(1);
    expect(red.yellows).toBe(0);
    expect(selectiveWeights(1, 1, 0).yellows).toBe(1);
    expect(selectiveWeights(0.9, 0.9, 0.9).whites).toBeCloseTo(0.8, 5);
    expect(selectiveWeights(0.5, 0.5, 0.5).neutrals).toBe(1);
  });

  it('takes red out of reds with cyan, and leaves blues alone', () => {
    const data = pixels([230, 40, 40], [40, 40, 230]);
    selectiveColor(data, {
      colors: { reds: { cyan: 100, magenta: 0, yellow: 0, black: 0 } },
      relative: false,
    });
    expect(rgbAt(data, 0)[0]).toBeLessThan(100);
    expect(rgbAt(data, 1)).toEqual([40, 40, 230]);
  });

  it('in relative mode changes a channel by the ink it already has', () => {
    const full = pixels([255, 0, 0]);
    selectiveColor(full, {
      colors: { reds: { cyan: 100, magenta: 0, yellow: 0, black: 0 } },
      relative: true,
    });
    expect(rgbAt(full, 0)).toEqual([255, 0, 0]);
  });
});
