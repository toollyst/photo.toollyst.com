import { describe, expect, it } from 'vitest';

import { deinterlace, ntscColors } from '../../src/filters/video';

const W = 3;
const H = 5;

/** Each line a gray: line y is 10 + 40y. */
function lines() {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = 10 + 40 * y;
      data.set([v, v, v, 255], (y * W + x) * 4);
    }
  }
  return data;
}

const line = (data: Uint8ClampedArray, y: number) => data[y * W * 4];

describe('video filters', () => {
  it('de-interlace remakes the dropped lines from the ones kept', () => {
    const odd = deinterlace(lines(), W, H, 'odd', 'interpolation');
    // Odd lines are rows 0, 2, 4: each the mean of its neighbours.
    expect([0, 1, 2, 3, 4].map((y) => line(odd, y))).toEqual([
      50, 50, 90, 130, 130,
    ]);
    const even = deinterlace(lines(), W, H, 'even', 'duplication');
    expect([0, 1, 2, 3, 4].map((y) => line(even, y))).toEqual([
      10, 10, 90, 90, 170,
    ]);
  });

  it('NTSC colors tones down a color too strong and leaves grays and soft colors', () => {
    const data = new Uint8ClampedArray([
      255, 0, 0, 255, 128, 128, 128, 255, 140, 120, 100, 255, 0, 0, 255, 200,
    ]);
    const out = ntscColors(data);
    // Gray and a soft brown pass as they are, alpha too.
    expect([...out.slice(4, 12)]).toEqual([...data.slice(4, 12)]);
    expect(out[15]).toBe(200);
    // Pure red and blue lose chroma but keep their hue.
    const redChroma = out[0] - out[1];
    expect(redChroma).toBeLessThan(255);
    expect(out[0]).toBeGreaterThan(out[1]);
    expect(out[1]).toBe(out[2]);
    expect(out[14]).toBeGreaterThan(out[12]);
    expect(out[14]).toBeLessThan(255);
  });
});
