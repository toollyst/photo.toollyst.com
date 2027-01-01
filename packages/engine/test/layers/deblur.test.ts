import { describe, expect, it } from 'vitest';

import { passesFor } from '../../src/layers/deblur/model';
import { addSmoothly, smallerBy } from '../../src/render/models/redraw/redrawn';

/* How a shake too broad for its model is brought within its reach, and what it changed laid back. */

describe('the sizes the model sees a shaken photo at', () => {
  it('are the photo’s own for a small shake, smaller for a broader one', () => {
    expect(passesFor('small', 1)).toEqual([1]);
    expect(passesFor('medium', 1)).toEqual([2]);
    expect(passesFor('large', 1)).toEqual([4, 2]);
  });

  it('are as much larger on a smaller copy, where the shake is smaller too', () => {
    expect(passesFor('large', 0.5)).toEqual([2, 1]);
    expect(passesFor('large', 2048 / 6000)).toEqual([1]);
    expect(passesFor('medium', 0.5)).toEqual([1]);
    expect(passesFor('small', 0.5)).toEqual([1]);
  });

  it('are never less than a pixel', () => {
    expect(smallerBy({ width: 901, height: 1 }, 4)).toEqual({
      width: 225,
      height: 1,
    });
  });
});

describe('a smaller picture’s change laid back', () => {
  const size = { width: 8, height: 4 };
  const at = { x: 0, y: 0, ...size };
  const gray = () => new Float32Array(8 * 4 * 4).fill(100);

  it('is the same everywhere where it was, and leaves the alpha', () => {
    const data = gray();
    const change = new Int16Array(4 * 2 * 3).fill(7);
    addSmoothly(data, at, size, change, { width: 4, height: 2 });
    for (let i = 0; i < data.length; i++) {
      expect(data[i]).toBe(i % 4 === 3 ? 100 : 107);
    }
  });

  it('rises evenly between its pixels, band by band as in one', () => {
    const change = Int16Array.from(
      { length: 4 * 2 * 3 },
      (_, i) => (Math.floor(i / 3) % 4) * 10,
    );
    const small = { width: 4, height: 2 };
    const whole = gray();
    addSmoothly(whole, at, size, change, small);
    // Pixel 3 of 8 lies a quarter past the second of four.
    expect(whole[3 * 4]).toBeCloseTo(100 + 12.5, 5);
    const bands = gray();
    for (const y of [0, 1, 2, 3]) {
      addSmoothly(
        bands.subarray(y * 32, (y + 1) * 32),
        { x: 0, y, width: 8, height: 1 },
        size,
        change,
        small,
      );
    }
    expect(bands).toEqual(whole);
  });
});
