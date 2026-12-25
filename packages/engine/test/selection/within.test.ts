import { describe, expect, it } from 'vitest';

import { expand } from '../../src/selection/modify';
import { changeWithin } from '../../src/selection/within';
import type { Alpha } from '../../src/style/alpha';

const S = 40;

/** Rows from `top` down selected, across the whole S × S picture. */
function below(top: number): Alpha {
  const data = new Uint8ClampedArray(S * S);
  data.fill(255, top * S);
  return { data, width: S, height: S };
}

const at = (alpha: Alpha, x: number, y: number) => alpha.data[y * S + x];

describe('a change within a box', () => {
  it('changes inside the box and leaves the rest as it was', () => {
    const edge = below(20);
    const out = changeWithin(
      edge,
      null,
      { x: 0, y: 0, width: 0.5, height: 1 },
      4,
      1,
      (alpha) => expand(alpha, 3),
    );
    // The left half grew up by three rows; the right half did not.
    expect(at(out, 5, 18)).toBe(255);
    expect(at(out, 30, 18)).toBe(0);
    expect(at(out, 30, 25)).toBe(255);
    expect(edge.data[18 * S + 5]).toBe(0);
  });

  it('fades the change in from the box’s edge, not at the picture’s', () => {
    const out = changeWithin(
      below(20),
      null,
      { x: 0, y: 0, width: 0.5, height: 1 },
      4,
      8,
      (alpha) => expand(alpha, 3),
    );
    // At the picture's left edge the change is whole; toward the box's
    // right side (x 20) it fades out.
    expect(at(out, 0, 18)).toBe(255);
    expect(at(out, 19, 18)).toBeLessThan(40);
    expect(at(out, 16, 18)).toBeGreaterThan(at(out, 19, 18));
  });

  it('changes nothing when the box is off the picture, as a crop may leave it', () => {
    const edge = below(20);
    for (const at of [
      { x: 1.2, y: 0 },
      { x: -0.9, y: 0 },
      { x: 0, y: 1 },
      { x: 0, y: -0.8 },
    ]) {
      const out = changeWithin(
        edge,
        null,
        { ...at, width: 0.8, height: 0.8 },
        4,
        2,
        () => below(0),
      );
      expect(out.data).toEqual(edge.data);
    }
  });

  it('reads the picture cut to the same part', () => {
    const pixels = new Uint8ClampedArray(S * S * 4);
    for (let p = 0; p < S * S; p++) pixels[p * 4] = p % S;
    let seen: Uint8ClampedArray | null = null;
    changeWithin(
      below(20),
      pixels,
      { x: 0.5, y: 0.5, width: 0.25, height: 0.25 },
      2,
      1,
      (alpha, cut) => {
        seen = cut;
        expect(alpha.width).toBe(14);
        return alpha;
      },
    );
    // The first pixel read is x 18: the box's 20, less the margin.
    expect((seen as unknown as Uint8ClampedArray)[0]).toBe(18);
  });
});
