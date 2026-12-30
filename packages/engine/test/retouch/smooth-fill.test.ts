import { describe, expect, test } from 'vitest';

import { smoothFill } from '../../src/retouch/smooth-fill';

const [width, height] = [120, 60];

/** A wall lit from the left, with grain when asked. */
const wall = (grain = 0) => {
  const data = new Uint8ClampedArray(width * height * 4);
  let state = 7;
  for (let i = 0; i < width * height; i++) {
    const light = 200 - (i % width);
    for (let c = 0; c < 3; c++) {
      state = (state * 16807) % 2147483647;
      data[i * 4 + c] = light - c * 20 + (state / 2147483647 - 0.5) * grain;
    }
    data[i * 4 + 3] = 255;
  }
  return { width, height, data };
};

/** Bars, as letters are, a few pixels wide. */
const bars = Uint8Array.from({ length: width * height }, (_, i) => {
  const x = i % width;
  const y = Math.floor(i / width);
  return x > 15 && x < 105 && y > 10 && y < 50 && x % 12 < 5 ? 1 : 0;
});

const painted = (picture: ReturnType<typeof wall>) => {
  const data = new Uint8ClampedArray(picture.data);
  bars.forEach((each, i) => {
    if (each) data.set([10, 10, 10], i * 4);
  });
  return { ...picture, data };
};

const apart = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
  let [sum, most, count] = [0, 0, 0];
  bars.forEach((each, i) => {
    if (!each) return;
    for (let c = 0; c < 3; c++) {
      const off = Math.abs(a[i * 4 + c] - b[i * 4 + c]);
      sum += off;
      most = Math.max(most, off);
      count += 1;
    }
  });
  return { mean: sum / count, most };
};

describe('a hole filled smoothly from its edges', () => {
  test('a lit wall runs on under what was on it, and nothing else changes', () => {
    const was = wall();
    const now = smoothFill(painted(was), bars);
    expect(apart(now.data, was.data).most).toBeLessThanOrEqual(3);
    bars.forEach((each, i) => {
      if (!each) expect(now.data[i * 4]).toBe(was.data[i * 4]);
    });
  });

  test('the grain round it goes over it, the same each time', () => {
    const was = wall(24);
    const now = smoothFill(painted(was), bars);
    const spread = (data: Uint8ClampedArray) => {
      let [sum, count] = [0, 0];
      bars.forEach((each, i) => {
        if (!each || !bars[i + 1]) return;
        sum += Math.abs(data[i * 4] - data[(i + 1) * 4]);
        count += 1;
      });
      return sum / count;
    };
    expect(spread(now.data) / spread(was.data)).toBeGreaterThan(0.7);
    expect(spread(now.data) / spread(was.data)).toBeLessThan(1.4);
    expect(smoothFill(painted(was), bars).data).toEqual(now.data);
    expect(smoothFill(painted(was), bars, 2).data).not.toEqual(now.data);
  });

  test('a hole at the edge of the picture, and one that is all of it', () => {
    const was = wall();
    const edge = Uint8Array.from(bars, (_, i) => (i % width < 6 ? 1 : 0));
    const now = smoothFill(was, edge);
    expect(
      Math.abs(now.data[4 * width] - was.data[4 * (width + 6)]),
    ).toBeLessThan(8);
    const all = new Uint8Array(width * height).fill(1);
    expect(smoothFill(was, all).data).toEqual(was.data);
  });
});
