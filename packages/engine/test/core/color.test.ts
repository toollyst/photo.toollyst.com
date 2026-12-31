import { describe, expect, test } from 'vitest';

import {
  colorStats,
  extremeness,
  matchColors,
} from '../../src/core/color/color-match';
import {
  byteOfLinear,
  LINEAR_OF_BYTE,
  linearOfOklab,
  oklabOf,
  toLinear,
} from '../../src/core/color/color-space';
import {
  areaColor,
  whiteBalance,
  whiteBalanceMatrix,
} from '../../src/core/color/white-balance';

type Picture = { width: number; height: number; data: Uint8ClampedArray };

/** A picture whose pixels come from `colorAt(x, y)` (RGB or RGBA). */
function picture(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => number[],
): Picture {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = colorAt(x, y);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

const at = (pixels: Picture, x: number, y: number) => {
  const i = (y * pixels.width + x) * 4;
  return [...pixels.data.slice(i, i + 3)];
};

const luma = ([r, g, b]: number[]) =>
  0.2126 * toLinear(r / 255) +
  0.7152 * toLinear(g / 255) +
  0.0722 * toLinear(b / 255);

/** A neutral color has its channels within `by` of each other. */
const neutral = (rgb: number[], by = 1) =>
  Math.max(...rgb) - Math.min(...rgb) <= by;

describe('color spaces', () => {
  test('every sRGB byte comes back from linear light', () => {
    for (let v = 0; v < 256; v++) {
      expect(byteOfLinear(LINEAR_OF_BYTE[v])).toBe(v);
    }
    expect(byteOfLinear(-0.2)).toBe(0);
    expect(byteOfLinear(1.7)).toBe(255);
  });

  test('Oklab: white is L 1 with no color, and colors come back', () => {
    const lab = [0, 0, 0];
    oklabOf(1, 1, 1, lab);
    expect(lab[0]).toBeCloseTo(1, 4);
    expect(Math.abs(lab[1]) + Math.abs(lab[2])).toBeLessThan(1e-4);
    const rgb = [0, 0, 0];
    oklabOf(0.7, 0.2, 0.05, lab);
    linearOfOklab(lab[0], lab[1], lab[2], rgb);
    expect(rgb[0]).toBeCloseTo(0.7, 5);
    expect(rgb[1]).toBeCloseTo(0.2, 5);
    expect(rgb[2]).toBeCloseTo(0.05, 5);
  });
});

describe('white balance', () => {
  test('a part that is already neutral changes nothing', () => {
    const m = whiteBalanceMatrix([0.3, 0.3, 0.3]);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => {
      expect(m[i]).toBeCloseTo(v, 4);
    });
  });

  test('the tinted part turns grey at its own brightness; the rest moves with it', () => {
    // A bluish grey card on the left, a warm red on the right.
    const photo = picture(40, 20, (x) =>
      x < 20 ? [150, 160, 190] : [200, 80, 60],
    );
    const before = at(photo, 5, 5);
    const red = at(photo, 30, 5);
    whiteBalance(photo, { x: 0.05, y: 0.1, width: 0.3, height: 0.8 });
    const card = at(photo, 5, 5);
    expect(neutral(card)).toBe(true);
    expect(Math.abs(luma(card) - luma(before))).toBeLessThan(0.005);
    // The red gets warmer, as the light's blue is taken out of it too.
    const warmer = at(photo, 30, 5);
    expect(warmer[0]).toBeGreaterThanOrEqual(red[0]);
    expect(warmer[2]).toBeLessThan(red[2]);
  });

  test('a pink-cast white background turns white', () => {
    const photo = picture(10, 10, () => [252, 232, 238]);
    whiteBalance(photo, { x: 0, y: 0, width: 1, height: 1 });
    expect(neutral(at(photo, 3, 3))).toBe(true);
    expect(at(photo, 3, 3)[0]).toBeGreaterThan(236);
  });

  test('the part is read without see-through or blown-out pixels', () => {
    const photo = picture(
      4,
      1,
      (x) =>
        [
          [255, 255, 255],
          [100, 120, 140],
          [0, 0, 0, 0],
          [100, 120, 140],
        ][x],
    );
    const white = areaColor(photo, { x: 0, y: 0, width: 1, height: 1 });
    expect(white?.[0]).toBeCloseTo(toLinear(100 / 255), 5);
    expect(white?.[2]).toBeCloseTo(toLinear(140 / 255), 5);
    expect(
      areaColor(
        picture(2, 2, () => [255, 255, 255]),
        { x: 0, y: 0, width: 1, height: 1 },
      ),
    ).toBeNull();
  });

  test('a loose frame reads its white, not the average of all in it', () => {
    // A warm-lit white wall with a dark brown chair in front of most of it.
    const photo = picture(40, 40, (x, y) =>
      x > 4 && x < 36 && y > 4 ? [70, 40, 25] : [240, 225, 200],
    );
    whiteBalance(photo, { x: 0, y: 0, width: 1, height: 1 });
    expect(neutral(at(photo, 1, 1))).toBe(true);
  });

  test('noise in a grey card does not tint the reading', () => {
    // Each channel jitters on its own around 128 (a fixed-seed random).
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const card = picture(64, 64, () =>
      [0, 1, 2].map(() => 128 + Math.round((random() - 0.5) * 12)),
    );
    const white = areaColor(card, { x: 0, y: 0, width: 1, height: 1 });
    if (!white) throw new Error('no white');
    expect(Math.max(...white) / Math.min(...white)).toBeLessThan(1.02);
  });

  test('a part too dark to tell, or pure white, leaves the photo as it is', () => {
    for (const color of [
      [0, 0, 1],
      [255, 255, 255],
    ]) {
      const photo = picture(4, 4, (x) => (x < 2 ? color : [120, 60, 30]));
      const before = [...photo.data];
      whiteBalance(photo, { x: 0, y: 0, width: 0.5, height: 1 });
      expect([...photo.data]).toEqual(before);
    }
  });

  test('the part can be read from a smaller copy of the picture', () => {
    const big = picture(40, 40, (x) =>
      x < 20 ? [200, 180, 150] : [90, 140, 60],
    );
    const small = picture(4, 4, (x) =>
      x < 2 ? [200, 180, 150] : [90, 140, 60],
    );
    whiteBalance(big, { x: 0, y: 0, width: 0.5, height: 1 }, small);
    expect(neutral(at(big, 3, 3))).toBe(true);
  });
});

/** Mean RGB of a picture's pixels. */
const meanOf = (pixels: Picture) => {
  const sum = [0, 0, 0];
  for (let i = 0; i < pixels.data.length; i += 4) {
    for (let c = 0; c < 3; c++) sum[c] += pixels.data[i + c];
  }
  return sum.map((s) => s / (pixels.data.length / 4));
};

/** A picture of noisy colors around `rgb`. */
const around = (rgb: number[], width = 32, height = 32) =>
  picture(width, height, (x, y) =>
    rgb.map((v, c) => v + (((x * 7 + y * 13 + c * 5) % 21) - 10) * 2),
  );

describe('match color', () => {
  test('whites count as white only when light and colorless; blacks always', () => {
    const lab = [0, 0, 0];
    const extreme = (r: number, g: number, b: number) => {
      oklabOf(LINEAR_OF_BYTE[r], LINEAR_OF_BYTE[g], LINEAR_OF_BYTE[b], lab);
      return extremeness(lab[0], lab[1], lab[2]);
    };
    expect(extreme(255, 255, 255)).toBe(1);
    expect(extreme(250, 244, 246)).toBeGreaterThan(0.9);
    expect(extreme(255, 230, 0)).toBe(0);
    expect(extreme(128, 128, 128)).toBe(0);
    expect(extreme(6, 4, 10)).toBe(1);
  });

  test("the photo's mean color moves to the reference's", () => {
    const photo = around([90, 130, 180]);
    const reference = around([200, 150, 90]);
    const own = colorStats(photo, false);
    const target = colorStats(reference, false);
    if (!own || !target) throw new Error('no stats');
    matchColors(photo.data, own, target, {
      light: 1,
      color: 1,
      ignoreExtremes: false,
    });
    meanOf(photo).forEach((v, c) => {
      expect(Math.abs(v - meanOf(reference)[c])).toBeLessThan(6);
    });
  });

  test('light and color follow apart; none of either changes nothing', () => {
    const base = around([90, 130, 180]);
    const target = colorStats(around([200, 150, 90]), false);
    const own = colorStats(base, false);
    if (!own || !target) throw new Error('no stats');
    const run = (light: number, color: number) => {
      const copy = { ...base, data: base.data.slice() };
      matchColors(copy.data, own, target, {
        light,
        color,
        ignoreExtremes: false,
      });
      return copy;
    };
    const none = run(0, 0);
    for (let i = 0; i < base.data.length; i++) {
      expect(Math.abs(none.data[i] - base.data[i])).toBeLessThanOrEqual(1);
    }
    // Color only: as light as before, but warmer.
    const colorOnly = meanOf(run(0, 1));
    const lightOf = (rgb: number[]) => luma(rgb);
    expect(Math.abs(lightOf(colorOnly) - lightOf(meanOf(base)))).toBeLessThan(
      0.03,
    );
    expect(colorOnly[0]).toBeGreaterThan(meanOf(base)[0] + 40);
  });

  test('a white background neither counts nor takes the tint', () => {
    // A blue product on white, matched to a warm photo.
    const photo = picture(32, 32, (x, y) =>
      x > 8 && x < 24 && y > 8 && y < 24 ? [60, 90, 170] : [255, 255, 255],
    );
    const reference = around([190, 140, 100]);
    const own = colorStats(photo, true);
    const target = colorStats(reference, true);
    if (!own || !target) throw new Error('no stats');
    // Only the product counted.
    const product = colorStats(
      picture(4, 4, () => [60, 90, 170]),
      true,
    );
    expect(own.mean[2]).toBeCloseTo(product?.mean[2] ?? 0, 3);
    matchColors(photo.data, own, target, {
      light: 1,
      color: 1,
      ignoreExtremes: true,
    });
    expect(at(photo, 1, 1)).toEqual([255, 255, 255]);
    const moved = at(photo, 16, 16);
    expect(moved[0]).toBeGreaterThan(60 + 60);
  });

  test('a near-grey photo is not blown into blotches by a colorful one', () => {
    const grey = around([128, 128, 128]);
    const own = colorStats(grey, false);
    const target = colorStats(
      picture(32, 32, (x) => (x % 2 ? [255, 0, 0] : [0, 0, 255])),
      false,
    );
    if (!own || !target) throw new Error('no stats');
    const spread = own.deviation[1];
    matchColors(grey.data, own, target, {
      light: 0,
      color: 1,
      ignoreExtremes: false,
    });
    const after = colorStats(grey, false);
    expect(after?.deviation[1] ?? 0).toBeLessThan(spread * 2.2 + 0.01);
  });
});

describe('match color on the GPU engine’s floats (levels)', () => {
  const floatsOf = (data: ArrayLike<number>) => Float32Array.from(data);

  test('counts the same numbers as the bytes they hold', () => {
    const photo = around([90, 130, 180]);
    const bytes = colorStats(photo, true);
    const floats = colorStats({ ...photo, data: floatsOf(photo.data) }, true);
    if (!bytes || !floats) throw new Error('no stats');
    // The bytes' table holds float32s; the floats' light is worked out.
    for (let c = 0; c < 3; c++) {
      expect(floats.mean[c]).toBeCloseTo(bytes.mean[c], 7);
      expect(floats.deviation[c]).toBeCloseTo(bytes.deviation[c], 7);
    }
  });

  test('moves colors as the bytes do, unrounded, past white unclipped', () => {
    const photo = around([90, 130, 180]);
    const own = colorStats(photo, false);
    const target = colorStats(around([200, 150, 90]), false);
    if (!own || !target) throw new Error('no stats');
    const floats = floatsOf(photo.data);
    const options = { light: 1, color: 1, ignoreExtremes: false };
    matchColors(photo.data, own, target, options);
    matchColors(floats, own, target, options);
    let apart = 0;
    let whole = true;
    for (let i = 0; i < floats.length; i++) {
      apart = Math.max(apart, Math.abs(floats[i] - photo.data[i]));
      if (i % 4 !== 3 && !Number.isInteger(floats[i])) whole = false;
    }
    // The bytes round once and read a 2^14-step table.
    expect(apart).toBeLessThanOrEqual(0.75);
    expect(whole).toBe(false);
    // A reference lighter than white: the light past it is kept.
    const bright = floatsOf(around([200, 200, 200]).data);
    const own2 = colorStats({ width: 32, height: 32, data: bright }, false);
    if (!own2) throw new Error('no stats');
    const lighter = { ...own2, mean: [1.1, 0, 0] as typeof own2.mean };
    matchColors(bright, own2, lighter, options);
    const most = Math.max(...bright.filter((_, i) => i % 4 !== 3));
    expect(most).toBeGreaterThan(260);
  });
});
