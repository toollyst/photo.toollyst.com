import { describe, expect, it } from 'vitest';

import { blockGridOffset, removeJpegArtifacts } from '../../src/filters/detail';

const W = 64;
const H = 48;

/**
 * Gray 8 × 8 blocks a little apart, as a JPEG leaves a smooth gradient,
 * with the grid `shift` pixels in (a crop), and a real edge down the
 * middle (dark to light) on a line of the grid when `edge`.
 */
function blocky(shift = 0, edge = false) {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const bx = Math.floor((x + 8 - shift) / 8);
      const by = Math.floor((y + 8 - shift) / 8);
      const value = edge && x >= 32 + shift ? 200 : 100 + ((bx + by) % 3) * 6;
      const i = (y * W + x) * 4;
      data.set([value, value, value, 255], i);
    }
  }
  return data;
}

/** The biggest step between neighbours across, from `from` on. */
function biggestStep(data: Uint8ClampedArray, y: number, from = 1, to = W) {
  let most = 0;
  for (let x = from; x < to; x++) {
    const i = (y * W + x) * 4;
    most = Math.max(most, Math.abs(data[i] - data[i - 4]));
  }
  return most;
}

describe('remove JPEG artifact', () => {
  it('finds where the block grid lies, a crop or not', () => {
    expect(blockGridOffset(blocky(), W, H, true)).toBe(0);
    expect(blockGridOffset(blocky(3), W, H, true)).toBe(3);
    expect(blockGridOffset(blocky(3), W, H, false)).toBe(3);
  });

  it('spreads the small steps between blocks over the pixels round them', () => {
    const data = blocky(3);
    expect(biggestStep(data, 20)).toBe(12);
    removeJpegArtifacts(data, W, H);
    expect(biggestStep(data, 20)).toBeLessThanOrEqual(3);
    expect(data[3]).toBe(255);
  });

  it('keeps a real edge on the grid', () => {
    const data = blocky(0, true);
    removeJpegArtifacts(data, W, H);
    const at = (x: number) => data[(20 * W + x) * 4];
    expect(at(31)).toBeLessThan(115);
    expect(at(32)).toBe(200);
  });

  it('leaves a picture with no blocks as it is', () => {
    let s = 7;
    const data = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < data.length; i += 4) {
      s = (s * 16807) % 2147483647;
      const value = 80 + (s % 60);
      data.set([value, value, value, 255], i);
    }
    const before = data.slice();
    expect(blockGridOffset(data, W, H, true)).toBeNull();
    removeJpegArtifacts(data, W, H);
    expect(data).toEqual(before);
  });
});
