import { describe, expect, it } from 'vitest';

import { dither8 } from '../../src/codecs/dither';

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
