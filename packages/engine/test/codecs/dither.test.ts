import { describe, expect, it } from 'vitest';

import {
  DITHER_ACROSS,
  DITHER_DOWN,
  DITHER_START,
  dither8,
  ditherLevel,
  ditherThreshold,
} from '../../src/codecs/dither';

/** A gray ramp from `from` to `to` across `width` pixels, `height` rows, opaque. */
function ramp(width: number, height: number, from: number, to: number) {
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const v = from + ((to - from) * x) / (width - 1);
      data.set([v, v, v, 1], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}

/** The longest run of one value in a row of `values`. */
function longestRun(values: ArrayLike<number>) {
  let longest = 0;
  let run = 0;
  for (let i = 0; i < values.length; i++) {
    run = i && values[i] === values[i - 1] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return longest;
}

describe('dither to 8 bits', () => {
  const width = 4096;
  const rows = 8;
  const picture = ramp(width, rows, 0, 0.05);

  it('rounding alone bands a slow ramp into long flat runs', () => {
    const naive = Array.from({ length: width }, (_, x) =>
      Math.round(picture.data[x * 4] * 255),
    );
    expect(longestRun(naive)).toBeGreaterThan(300);
  });

  it('dithered, every 64 pixels average to the true ramp within half a level', () => {
    const out = dither8(picture);
    let worst = 0;
    for (let y = 0; y < rows; y++) {
      const row = Array.from(
        { length: width },
        (_, x) => out[(y * width + x) * 4],
      );
      for (let from = 0; from + 64 <= width; from += 8) {
        let sum = 0;
        let truth = 0;
        for (let x = from; x < from + 64; x++) {
          sum += row[x];
          truth += picture.data[(y * width + x) * 4] * 255;
        }
        worst = Math.max(worst, Math.abs(sum - truth) / 64);
      }
    }
    expect(worst).toBeLessThan(0.5);
    // Gray stays gray: the same threshold for R, G and B.
    let colored = 0;
    for (let at = 0; at < out.length; at += 4) {
      if (out[at + 1] !== out[at] || out[at + 2] !== out[at]) colored++;
      if (out[at + 3] !== 255) colored++;
    }
    expect(colored).toBe(0);
  });

  it('gives the same bytes every time', () => {
    const first = dither8(picture);
    const second = dither8(picture);
    expect(first.length).toBe(second.length);
    expect(first.findIndex((v, i) => v !== second[i])).toBe(-1);
  });

  it('cuts to 0–1: below 0 and NaN are 0, 1 and above are 255', () => {
    const data = Float32Array.from([-1, Number.NaN, 0, 0, 1, 2, 7, 1]);
    expect([...dither8({ data, width: 2, height: 1 })]).toEqual([
      0, 0, 0, 0, 255, 255, 255, 255,
    ]);
  });
});

describe('the dither threshold', () => {
  it('is the R2 sequence at the pixel: 0.5 + x / plastic + y / plastic²', () => {
    const plastic = 1.324717957244746;
    let worst = 0;
    for (const [x, y] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [17, 3],
      [4095, 7],
      [16383, 16383],
      [299_999, 123_456],
    ]) {
      const r2 = (0.5 + x / plastic + y / plastic ** 2) % 1;
      const apart = Math.abs(ditherThreshold(x, y) - r2);
      worst = Math.max(worst, Math.min(apart, 1 - apart));
    }
    // Steps rounded to whole numbers of 2⁻³² (the same sum on the GPU, mod
    // 2³²): far from the corner it is still the sequence, within 10⁻⁴ of
    // it at 300,000 px (a ten-thousandth of a level's threshold).
    expect(worst).toBeLessThan(1e-4);
  });

  it('is 0–1 and a whole number of 2⁻²⁴, so a 32-bit float holds it exactly', () => {
    for (let i = 0; i < 1000; i++) {
      const t = ditherThreshold(i * 37, i * 11);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(1);
      expect(Math.fround(t)).toBe(t);
      expect(Number.isInteger(t * 2 ** 24)).toBe(true);
    }
  });

  it('steps by whole numbers of 2⁻³²', () => {
    expect(DITHER_START).toBe(2 ** 31);
    expect(DITHER_ACROSS).toBe(Math.round(0.7548776662466927 * 2 ** 32));
    expect(DITHER_DOWN).toBe(Math.round(0.5698402909980532 * 2 ** 32));
  });

  it('rounds a level as a 32-bit float sum does (what the GPU works out)', () => {
    // v·255 and + t each rounded to a 32-bit float, then floored.
    const v = Math.fround(0.6);
    const t = ditherThreshold(5, 9);
    const f32 = Math.floor(Math.fround(Math.fround(v * 255) + t));
    expect(ditherLevel(v, t)).toBe(f32);
    expect(ditherLevel(-0.1, 0.99)).toBe(0);
    expect(ditherLevel(Number.NaN, 0.5)).toBe(0);
    expect(ditherLevel(1, 0)).toBe(255);
    expect(ditherLevel(3.5, 0.99)).toBe(255);
    expect(ditherLevel(254.9 / 255, 0.99)).toBe(255);
  });
});

describe('dither a part', () => {
  it('gives the bytes of that part of the whole picture', () => {
    const whole = ramp(64, 16, 0.2, 0.3);
    const all = dither8(whole);
    const [x0, y0, w, h] = [5, 3, 40, 9];
    const data = new Float32Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      data.set(
        whole.data.subarray(
          ((y0 + y) * 64 + x0) * 4,
          ((y0 + y) * 64 + x0 + w) * 4,
        ),
        y * w * 4,
      );
    }
    const part = dither8({ data, width: w, height: h }, { x: x0, y: y0 });
    let apart = 0;
    for (let y = 0; y < h; y++) {
      for (let i = 0; i < w * 4; i++) {
        if (part[y * w * 4 + i] !== all[((y0 + y) * 64 + x0) * 4 + i]) apart++;
      }
    }
    expect(apart).toBe(0);
  });
});
