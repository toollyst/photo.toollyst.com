import { describe, expect, it } from 'vitest';
import {
  LOOKS,
  lookColor,
  lookLine,
  lookMatrix,
  lookOffset,
} from '../../src/layers/filter/looks';

describe('filter looks', () => {
  it('tone lines give the byte tables the looks were made with', () => {
    for (const look of Object.values(LOOKS)) {
      const contrast = look.contrast ?? 1;
      for (let channel = 0; channel < 3; channel++) {
        const lift = (look.lift ?? [0, 0, 0])[channel];
        const gain = (look.gain ?? [255, 255, 255])[channel];
        const [k, c] = lookLine(look, channel);
        const before = new Uint8ClampedArray(256);
        const after = new Uint8ClampedArray(256);
        for (let v = 0; v < 256; v++) {
          before[v] =
            lift + (((v - 128) * contrast + 128) / 255) * (gain - lift);
          after[v] = k * v + c;
        }
        expect(after).toEqual(before);
      }
    }
  });

  it('works a color out unclipped, mixed by the amount', () => {
    // Sepia on white: past white in red, nothing clipped.
    const [r, g, b] = lookColor(LOOKS.sepia, [255, 255, 255], 1);
    expect(r).toBeCloseTo((0.393 + 0.769 + 0.189) * 255, 6);
    expect(g).toBeCloseTo((0.349 + 0.686 + 0.168) * 255, 6);
    expect(b).toBeCloseTo((0.272 + 0.534 + 0.131) * 255, 6);
    // Invert at half: mid gray of the color and its negative.
    expect(lookColor(LOOKS.invert, [10, 100, 200], 0.5)).toEqual([
      127.5, 127.5, 127.5,
    ]);
    // A look's matrix keeps gray gray when it only saturates.
    const m = lookMatrix(LOOKS.vivid);
    expect(m[0] + m[1] + m[2]).toBeCloseTo(1, 12);
    expect(lookOffset(LOOKS.warm)).toEqual([14, 4, -14]);
  });
});
