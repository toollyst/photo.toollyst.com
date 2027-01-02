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
import { colorGrading, gradeWeights } from '../../src/adjust/color-grading';
import { applyPresence } from '../../src/adjust/presence';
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

  it('gives each level as many tones, as Photoshop does', () => {
    const data = pixels([85, 86, 170], [171, 255, 0]);
    posterize(data, 3);
    expect(rgbAt(data, 0)).toEqual([0, 128, 128]);
    expect(rgbAt(data, 1)).toEqual([255, 255, 0]);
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

  it('mixes the light itself in linear light: red’s gray is brighter', () => {
    const row = (red: number, green: number, blue: number, constant = 0) => ({
      red,
      green,
      blue,
      constant,
    });
    const gray = {
      red: row(21.26, 71.52, 7.22),
      green: row(21.26, 71.52, 7.22),
      blue: row(21.26, 71.52, 7.22),
      monochrome: false,
    };
    const stored = pixels([255, 0, 0]);
    channelMixer(stored, gray);
    const light = pixels([255, 0, 0]);
    channelMixer(light, { ...gray, linear: true });
    // 21% of the stored value, or 21% of the light: about 54 against 127.
    expect(rgbAt(stored, 0)[0]).toBeCloseTo(54, -1);
    expect(Math.abs(rgbAt(light, 0)[0] - 127)).toBeLessThanOrEqual(1);
    // As they were, with nothing mixed in.
    const same = pixels([200, 50, 10]);
    channelMixer(same, {
      red: row(100, 0, 0),
      green: row(0, 100, 0),
      blue: row(0, 0, 100),
      monochrome: false,
      linear: true,
    });
    expect(rgbAt(same, 0)).toEqual([200, 50, 10]);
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

describe('applyPresence', () => {
  const size = 64;
  const scene = (color: (x: number, y: number) => [number, number, number]) => {
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        data.set([...color(x, y), 255], (y * size + x) * 4);
      }
    }
    return data;
  };
  const spread = (data: Uint8ClampedArray) => {
    let min = 255;
    let max = 0;
    for (let i = 0; i < data.length; i += 4) {
      min = Math.min(min, data[i + 1]);
      max = Math.max(max, data[i + 1]);
    }
    return max - min;
  };

  it('clarity adds local contrast in the midtones, and takes it out below zero', () => {
    // Soft stripes on mid gray.
    const stripes = () =>
      scene((x) => {
        const v = 128 + 20 * Math.sin(x / 2);
        return [v, v, v];
      });
    const more = stripes();
    applyPresence(more, size, size, { texture: 0, clarity: 100, dehaze: 0 });
    const less = stripes();
    applyPresence(less, size, size, { texture: 0, clarity: -100, dehaze: 0 });
    expect(spread(more)).toBeGreaterThan(spread(stripes()));
    expect(spread(less)).toBeLessThan(spread(stripes()));
  });

  it('texture changes fine detail and leaves a flat picture flat', () => {
    const flat = scene(() => [90, 120, 150]);
    applyPresence(flat, size, size, { texture: 100, clarity: 100, dehaze: 0 });
    expect(flat.slice(0, 3)).toEqual(Uint8ClampedArray.from([90, 120, 150]));
    const grain = () =>
      scene((x, y) => {
        const v = 128 + ((x * 7 + y * 13) % 5) * 6;
        return [v, v, v];
      });
    const smooth = grain();
    applyPresence(smooth, size, size, { texture: -100, clarity: 0, dehaze: 0 });
    expect(spread(smooth)).toBeLessThan(spread(grain()));
  });

  it('dehaze deepens a hazy picture and haze washes it out', () => {
    // A hazy scene: dark shapes seen through bright gray air.
    const hazy = () =>
      scene((x) => {
        const v = x < size / 2 ? 150 : 200;
        return [v, v + 5, v + 10];
      });
    const cleared = hazy();
    applyPresence(cleared, size, size, { texture: 0, clarity: 0, dehaze: 80 });
    const washed = hazy();
    applyPresence(washed, size, size, { texture: 0, clarity: 0, dehaze: -80 });
    expect(spread(cleared)).toBeGreaterThan(spread(hazy()));
    // The dark shape comes out of the haze; the air itself stays.
    expect(cleared[1]).toBeLessThan(155 - 40);
    expect(cleared[(size - 1) * 4 + 1]).toBeGreaterThan(195);
    expect(spread(washed)).toBeLessThan(spread(hazy()));
  });
});

describe('colorGrading', () => {
  const none = { hue: 0, saturation: 0, luminance: 0 };
  const grading = (over: Partial<Parameters<typeof colorGrading>[1]>) => ({
    shadows: none,
    midtones: none,
    highlights: none,
    global: none,
    blending: 50,
    balance: 0,
    ...over,
  });

  it('splits tones into shadows, midtones and highlights, moved by balance', () => {
    const dark = gradeWeights(0.1, 50, 0);
    expect(dark.shadows).toBeGreaterThan(dark.highlights);
    const bright = gradeWeights(0.9, 50, 0);
    expect(bright.highlights).toBeGreaterThan(bright.shadows);
    // More balance toward highlights: a midtone counts as more highlight.
    expect(gradeWeights(0.5, 50, 80).highlights).toBeGreaterThan(
      gradeWeights(0.5, 50, 0).highlights,
    );
    // More blending: the ranges overlap more.
    expect(gradeWeights(0.2, 100, 0).highlights).toBeGreaterThan(
      gradeWeights(0.2, 0, 0).highlights,
    );
  });

  it('teal shadows and orange highlights, brightness kept', () => {
    const data = pixels([40, 40, 40], [220, 220, 220]);
    colorGrading(
      data,
      grading({
        shadows: { hue: 190, saturation: 80, luminance: 0 },
        highlights: { hue: 35, saturation: 80, luminance: 0 },
      }),
    );
    const [sr, sg, sb] = rgbAt(data, 0);
    expect(sb).toBeGreaterThan(sr);
    expect(0.2126 * sr + 0.7152 * sg + 0.0722 * sb).toBeCloseTo(40, -1);
    const [hr, , hb] = rgbAt(data, 1);
    expect(hr).toBeGreaterThan(hb);
  });

  it('global luminance lifts everything', () => {
    const data = pixels([100, 100, 100]);
    colorGrading(
      data,
      grading({ global: { hue: 0, saturation: 0, luminance: 50 } }),
    );
    expect(rgbAt(data, 0)[0]).toBeGreaterThan(130);
  });
});
