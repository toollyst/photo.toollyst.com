import { describe, expect, it } from 'vitest';

import { dither8 } from '../../src/codecs/dither';
import { bandingOf, ramp16 } from '../../src/render/banding';

/*
 * The banding measure the read-back part is held to, and what it says of
 * a 16-bit sky-like ramp cut to 8 bits by rounding and by the dither.
 */

describe('banding', () => {
  it('counts the longest flat run and the worst local average', () => {
    expect(bandingOf([1, 1, 2, 2, 2, 3], [1, 1, 2, 2, 2, 3], 2)).toEqual({
      longestRun: 3,
      worstMean: 0,
    });
    // Stuck half a level low for a whole window.
    expect(bandingOf([4, 4, 4, 4], [4.5, 4.5, 4.5, 4.5], 4)).toEqual({
      longestRun: 4,
      worstMean: 0.5,
    });
  });

  it('makes a ramp of whole 16-bit levels', () => {
    const data = ramp16(5, 2, 0, 4);
    expect([...data.subarray(0, 20)]).toEqual(
      [0, 1, 2, 3, 4].flatMap((k) => {
        const v = Math.fround(k / 65535);
        return [v, v, v, 1];
      }),
    );
    expect([...data.subarray(20, 40)]).toEqual([...data.subarray(0, 20)]);
  });
});

describe('a 16-bit ramp cut to 8 bits', () => {
  // A sky: 4096 px across a twentieth of the range (13 levels of 255).
  const width = 4096;
  const rows = 8;
  const data = ramp16(width, rows, 13107, 16384);
  const truth = Array.from({ length: width }, (_, x) => data[x * 4] * 255);
  const rowOf = (bytes: ArrayLike<number>, y: number) =>
    Array.from({ length: width }, (_, x) => bytes[(y * width + x) * 4]);

  it('bands when rounded: runs of hundreds of pixels, off by most of half a level', () => {
    const rounded = truth.map(Math.round);
    const banding = bandingOf(rounded, truth);
    expect(banding.longestRun).toBeGreaterThan(300);
    expect(banding.worstMean).toBeGreaterThan(0.35);
  });

  it('does not band dithered: every 64 px average true within a twentieth of a level', () => {
    const bytes = dither8({ data, width, height: rows });
    let worst = 0;
    let longest = 0;
    for (let y = 0; y < rows; y++) {
      const banding = bandingOf(rowOf(bytes, y), truth);
      worst = Math.max(worst, banding.worstMean);
      longest = Math.max(longest, banding.longestRun);
    }
    expect(worst).toBeLessThan(0.05);
    // One level runs only where the value itself sits on a whole level.
    expect(longest).toBeLessThan(100);
  });
});
