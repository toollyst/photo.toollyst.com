import { describe, expect, it } from 'vitest';

import {
  layStroke,
  layStrokeOnFloats,
  paintedStroke,
} from '../../src/brush/paint';
import type { BrushBlend, Stroke } from '../../src/core/types';

/*
 * A brush stroke put on floats (the GPU engine's way) by the same rules
 * as on bytes: the same result, unrounded, and nothing clipped.
 */

const S = 40;

/** A picture under the strokes: colors across, alpha down, some of it clear. */
function under(): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const at = (y * S + x) * 4;
      pixels[at] = (x * 255) / (S - 1);
      pixels[at + 1] = 255 - (y * 255) / (S - 1);
      pixels[at + 2] = ((x + y) * 97) % 256;
      pixels[at + 3] = y < 6 ? 0 : (y * 255) / (S - 1);
    }
  }
  return pixels;
}

const stroke = (blend: BrushBlend, erase = false): Stroke => ({
  erase,
  size: 30,
  points: [0.1, 0.2, 0.9, 0.7],
  color: '#3080e0',
  brush: { blend, opacity: 70, hardness: 40, spacing: 10 },
});

const BLENDS: BrushBlend[] = [
  'normal',
  'behind',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
];

describe('a brush stroke put on floats', () => {
  for (const [blend, erase] of [
    ...BLENDS.map((blend) => [blend, false] as const),
    ['normal', true] as const,
  ]) {
    it(`gives the bytes' result unrounded: ${erase ? 'erasing' : blend}`, () => {
      const painted = paintedStroke(stroke(blend, erase), S, S, 3);
      expect(painted).not.toBeNull();
      if (!painted) return;
      const bytes = under();
      const floats = Float32Array.from(bytes, (v) => v / 255);
      layStroke(bytes, S, painted, blend, erase);
      layStrokeOnFloats(floats, S, painted, blend, erase);
      let far = 0;
      for (let i = 0; i < bytes.length; i++) {
        // Where nothing shows, the bytes keep no color worth comparing.
        const a = i - (i % 4) + 3;
        if (i !== a && bytes[a] === 0) continue;
        far = Math.max(far, Math.abs(floats[i] * 255 - bytes[i]));
      }
      // The bytes round once: half a level.
      expect(far).toBeLessThanOrEqual(0.5 + 1e-4);
    });
  }

  it('keeps light past white under it', () => {
    const painted = paintedStroke(stroke('normal'), S, S, 3);
    if (!painted) throw new Error('No paint.');
    const floats = new Float32Array(S * S * 4);
    for (let i = 0; i < floats.length; i += 4)
      floats.set([2, 1.5, -0.25, 1], i);
    layStrokeOnFloats(floats, S, painted, 'normal', false);
    // A pixel the paint barely touches stays past white, and below black.
    let past = 0;
    let below = 0;
    for (let i = 0; i < floats.length; i += 4) {
      if (floats[i] > 1.01) past++;
      if (floats[i + 2] < -0.01) below++;
    }
    expect(past).toBeGreaterThan(0);
    expect(below).toBeGreaterThan(0);
  });
});
