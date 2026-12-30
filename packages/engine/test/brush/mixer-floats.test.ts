import { describe, expect, it } from 'vitest';

import { strokeDabs } from '../../src/brush/dabs';
import { mixDabs } from '../../src/brush/mixer';
import type { Brush, Stroke } from '../../src/core/types';

/*
 * The mixer brush on floats (the GPU engine's way): the same rule as on
 * bytes, nothing rounded between dabs, and light past white kept.
 */

const S = 60;

const line = (brush: Brush): Stroke => ({
  erase: false,
  size: 12,
  points: [0.1, 0.4, 0.9, 0.6],
  color: '#20a0ff',
  brush: { mixer: true, ...brush },
});

/** Red on the left, green on the right, see-through along the top. */
function picture(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const right = x >= S / 2;
      data.set(
        [right ? 0 : 230, right ? 200 : 20, 40, y < 20 ? 120 : 255],
        (y * S + x) * 4,
      );
    }
  }
  return data;
}

describe('the mixer brush on floats', () => {
  for (const [name, brush] of [
    ['dry', { wet: 0, load: 30 }],
    ['wet', { wet: 80, load: 40, mix: 60 }],
    [
      'all canvas, reading under',
      { wet: 100, load: 0, mix: 100, sampleAll: true },
    ],
  ] as const) {
    it(`follows the bytes' rule unrounded: ${name}`, () => {
      const stroke = line(brush);
      const dabs = strokeDabs(stroke, S, S);
      const bytes = picture();
      const floats = Float32Array.from(bytes, (v) => v / 255);
      const under = new Uint8ClampedArray(S * S * 4).fill(255);
      const box = { x: 0, y: 0, width: S, height: S, side: S };
      const pickedBytes = mixDabs(
        { ...box, layer: bytes, under },
        dabs,
        stroke,
      );
      const pickedFloats = mixDabs(
        {
          ...box,
          layer: floats,
          under: Float32Array.from(under, (v) => v / 255),
        },
        dabs,
        stroke,
      );
      let far = 0;
      for (let i = 0; i < bytes.length; i++) {
        far = Math.max(far, Math.abs(floats[i] * 255 - bytes[i]));
      }
      // The bytes round each dab, and the next reads the rounding: a few
      // levels at most along the whole stroke.
      expect(far).toBeLessThan(3);
      expect(far).toBeGreaterThan(0);
      expect(pickedFloats?.amount ?? 0).toBeCloseTo(
        pickedBytes?.amount ?? 0,
        2,
      );
    });
  }

  it('keeps light past white it picks up', () => {
    const stroke = line({ wet: 100, load: 0, mix: 100 });
    const layer = new Float32Array(S * S * 4);
    for (let i = 0; i < layer.length; i += 4) layer.set([2, 1.5, -0.25, 1], i);
    mixDabs(
      { x: 0, y: 0, width: S, height: S, side: S, layer, under: null },
      strokeDabs(stroke, S, S),
      stroke,
    );
    const middle = ((S / 2) * S + S / 2) * 4;
    expect(layer[middle]).toBeGreaterThan(1.5);
    expect(layer[middle + 2]).toBeLessThan(0);
  });
});
