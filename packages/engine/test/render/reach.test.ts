import { describe, expect, it } from 'vitest';

import { lumaOf } from '../../src/core/color/histogram';
import { reachPicture } from '../../src/render/reach';

const pixels = (...all: [number, number, number, number?][]) =>
  Uint8ClampedArray.from(
    all.flatMap(([r, g, b, alpha = 255]) => [r, g, b, alpha]),
  );
const at = (data: Uint8ClampedArray, index: number) => [
  ...data.subarray(index * 4, index * 4 + 4),
];
const gray = (r: number, g: number, b: number) => {
  const y = lumaOf(r, g, b);
  return [y, y, y, 255];
};

describe('reachPicture', () => {
  it('keeps the color of a band and turns the rest gray', () => {
    const out = reachPicture(
      pixels([20, 60, 220], [220, 30, 30], [128, 128, 128], [40, 40, 200]),
      { reach: 'band', band: 'blue' },
    );
    // In the middle of the band.
    expect(at(out, 3)).toEqual([40, 40, 200, 255]);
    expect(at(out, 1)).toEqual(gray(220, 30, 30));
    expect(at(out, 2)).toEqual(gray(128, 128, 128));
    // Between blue and aqua: some of its color is left.
    const [r, g, b] = at(out, 0);
    expect(b).toBeGreaterThan(g);
    expect(b).toBeLessThan(220);
    expect(r).toBeGreaterThan(20);
  });

  it('keeps a faint color as much as the mixer moves it', () => {
    const [r, , b] = at(
      reachPicture(pixels([120, 120, 146]), { reach: 'band', band: 'blue' }),
      0,
    );
    // Half as clear as a color can be: half of it.
    expect(b - r).toBeGreaterThan(5);
    expect(b - r).toBeLessThan(20);
  });

  it('keeps the colors near a picked one, more of them with a wider range', () => {
    const colors = pixels([200, 100, 50], [190, 120, 80], [40, 80, 200]);
    const spread = (range: number, index: number) => {
      const out = reachPicture(colors, {
        reach: 'point',
        color: '#c86432',
        range,
      });
      const [r, g, b] = at(out, index);
      return Math.max(r, g, b) - Math.min(r, g, b);
    };
    expect(spread(0, 0)).toBe(150);
    expect(spread(0, 1)).toBeLessThan(20);
    expect(spread(100, 1)).toBe(110);
    expect(spread(100, 2)).toBe(0);
  });

  it('stands over what is under it: nothing of it is see-through', () => {
    const out = reachPicture(pixels([200, 100, 50, 0], [200, 100, 50, 128]), {
      reach: 'point',
      color: '#c86432',
      range: 50,
    });
    expect(out[3]).toBe(255);
    expect(out[7]).toBe(255);
    expect(at(out, 0).slice(0, 3)).toEqual([128, 128, 128]);
  });
});
