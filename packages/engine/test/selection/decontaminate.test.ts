import { describe, expect, it } from 'vitest';

import { boxBlur } from '../../src/core/pixels/box-blur';
import {
  decontaminate,
  FIRST_REACH,
  INSIDE,
  LAST_REACH,
  LEAST_WEIGHT,
} from '../../src/selection/decontaminate';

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

  it('works levels in floats unrounded, what the bytes round', () => {
    const { rgba, mask } = cutOut();
    const levels = Float32Array.from(rgba);
    decontaminate(rgba, mask, S, S, 70);
    decontaminate(levels, mask, S, S, 70);
    let fractional = false;
    for (let i = 0; i < rgba.length; i++) {
      expect(Math.abs(rgba[i] - levels[i])).toBeLessThanOrEqual(0.5);
      if (levels[i] % 1) fractional = true;
    }
    expect(fractional).toBe(true);
  });

  it('leaves it all as it was at 0', () => {
    const { rgba, mask } = cutOut();
    const before = rgba.slice();
    decontaminate(rgba, mask, S, S, 0);
    expect(rgba).toEqual(before);
  });
});

/** As it was worked out before, over the whole picture at once: what it gives is not to change. */
function whole(
  rgba: Uint8ClampedArray,
  mask: ArrayLike<number>,
  width: number,
  height: number,
  amount: number,
) {
  const strength = amount / 100;
  let left: number[] = [];
  const inside = new Float32Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    if (mask[p] > 0 && mask[p] < INSIDE) left.push(p);
    if (mask[p] < INSIDE) continue;
    const weight = rgba[p * 4 + 3] / 255;
    for (let c = 0; c < 3; c++) inside[p * 4 + c] = rgba[p * 4 + c] * weight;
    inside[p * 4 + 3] = weight;
  }
  const short = Math.min(width, height);
  for (
    let reach = FIRST_REACH;
    reach <= LAST_REACH && left.length;
    reach *= 2
  ) {
    const sums = inside.slice();
    boxBlur(sums, width, height, Math.max(1, (reach / 100) * short));
    left = left.filter((p) => {
      const weight = sums[p * 4 + 3];
      if (weight < LEAST_WEIGHT) return true;
      const t = strength * (1 - mask[p] / 255);
      for (let c = 0; c < 3; c++) {
        const near = sums[p * 4 + c] / weight;
        rgba[p * 4 + c] = rgba[p * 4 + c] + (near - rgba[p * 4 + c]) * t;
      }
      return false;
    });
  }
}

describe('decontaminate, worked out round the edge alone', () => {
  it.each([
    ['a thin edge', 14],
    ['a wide one', 260],
  ])('is to the byte what the whole at once gives: %s', (_, soft) => {
    const [width, height] = [1400, 1000];
    let seed = 7;
    const next = () => {
      seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
      return seed >> 16;
    };
    const rgba = new Uint8ClampedArray(width * height * 4);
    const mask = new Uint8Array(width * height);
    for (let y = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, p++) {
        const turn = Math.atan2(y - 480, x - 660);
        const away =
          280 + 60 * Math.sin(turn * 9) - Math.hypot(x - 660, y - 480);
        mask[p] = 255 * Math.max(0, Math.min(1, away / soft + 0.5));
        const lit = away > 0 ? 170 : 60;
        rgba[p * 4] = lit + (next() % 40);
        rgba[p * 4 + 1] = 200 - lit + (next() % 40);
        rgba[p * 4 + 2] = 90 + (next() % 40);
        // Some of it see-through already.
        rgba[p * 4 + 3] = x < 500 ? 255 : 255 - (next() % 90);
      }
    }
    const then = rgba.slice();
    whole(then, mask, width, height, 80);
    decontaminate(rgba, mask, width, height, 80);
    expect(rgba.findIndex((level, k) => level !== then[k])).toBe(-1);
  });
});
