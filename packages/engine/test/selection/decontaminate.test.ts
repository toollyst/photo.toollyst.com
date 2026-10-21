import { describe, expect, it } from 'vitest';

import { decontaminate } from '../../src/selection/decontaminate';

const S = 100;

/** Red inside x < 50, a green halo where the mask fades (x 50–59), green beyond. */
function cutOut() {
  const rgba = new Uint8ClampedArray(S * S * 4);
  const mask = new Uint8ClampedArray(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const p = y * S + x;
      const inside = x < 50;
      rgba.set(inside ? [220, 20, 20, 255] : [20, 200, 20, 255], p * 4);
      mask[p] = inside ? 255 : x < 60 ? Math.round((255 * (60 - x)) / 11) : 0;
    }
  }
  return { rgba, mask };
}

const at = (rgba: Uint8ClampedArray, x: number, y: number) =>
  Array.from(rgba.slice((y * S + x) * 4, (y * S + x) * 4 + 4));

describe('decontaminate colors', () => {
  it('takes the edge’s colors from inside, by how little shows', () => {
    const { rgba, mask } = cutOut();
    decontaminate(rgba, mask, S, S, 100);
    // Half shown: half way from the halo's green to the red inside.
    const [r, g] = at(rgba, 55, 50);
    expect(r).toBeGreaterThan(100);
    expect(g).toBeLessThan(120);
    // Inside, and where nothing shows, as they were; alpha untouched.
    expect(at(rgba, 20, 50)).toEqual([220, 20, 20, 255]);
    expect(at(rgba, 80, 50)).toEqual([20, 200, 20, 255]);
    expect(at(rgba, 55, 50)[3]).toBe(255);
  });

  it('leaves it all as it was at 0', () => {
    const { rgba, mask } = cutOut();
    const before = rgba.slice();
    decontaminate(rgba, mask, S, S, 0);
    expect(rgba).toEqual(before);
  });
});
