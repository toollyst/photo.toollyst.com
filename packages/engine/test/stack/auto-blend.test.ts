import { describe, expect, it } from 'vitest';

import { autoBlendMasks, type BlendPicture } from '../../src/stack/auto-blend';

const W = 80;
const H = 40;

/** Stripes (sharp) where `sharp` says, flat gray elsewhere; clear where `shows` says no. */
function picture(
  sharp: (x: number) => boolean,
  shows: (x: number) => boolean = () => true,
): BlendPicture {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const value = sharp(x) ? ((x + y) % 2 ? 230 : 30) : 128;
      data.set([value, value, value, shows(x) ? 255 : 0], (y * W + x) * 4);
    }
  }
  return { width: W, height: H, data };
}

const at = (mask: Uint8ClampedArray, x: number, y = H / 2) => mask[y * W + x];

describe('autoBlendMasks', () => {
  it('stack: each side from the layer sharp there', () => {
    const [bottom, top] = autoBlendMasks(
      [picture((x) => x < W / 2), picture((x) => x >= W / 2)],
      'stack',
    );
    // Each shows only on its sharp side.
    expect(at(bottom, 5)).toBe(255);
    expect(at(bottom, W - 5)).toBe(0);
    expect(at(top, 5)).toBe(0);
    expect(at(top, W - 5)).toBe(255);
  });

  it('panorama: each pixel from the layer it is furthest inside', () => {
    // Two halves overlapping in the middle third.
    const left = picture(
      () => false,
      (x) => x < (W * 2) / 3,
    );
    const right = picture(
      () => false,
      (x) => x >= W / 3,
    );
    const [bottom, top] = autoBlendMasks([left, right], 'panorama');
    expect(at(top, 5)).toBe(0);
    expect(at(top, W - 5)).toBe(255);
    // Where only the bottom one is, it shows; the seam is in the overlap.
    expect(at(bottom, 5)).toBe(255);
    expect(at(top, Math.round(W * 0.4))).toBeLessThan(128);
    expect(at(top, Math.round(W * 0.6))).toBeGreaterThan(128);
  });

  it('no layers, no masks', () => {
    expect(autoBlendMasks([], 'stack')).toEqual([]);
  });
});
