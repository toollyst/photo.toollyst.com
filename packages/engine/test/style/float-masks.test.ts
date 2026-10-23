import { describe, expect, it } from 'vitest';

import type { GlowStyle, ShadowStyle } from '../../src/layers/style';
import {
  type Alpha,
  blankLike,
  grow,
  isFloat,
  shrink,
} from '../../src/style/alpha';
import { type BevelStyle, bevelMasks, satinMask } from '../../src/style/bevel';
import { contourCurve, contoured } from '../../src/style/contour';
import {
  dropShadowMask,
  glowPixels,
  innerGlowMask,
  outerGlowMask,
  ranged,
  within,
} from '../../src/style/effects';

/*
 * The style masks on floats: the exact result the GPU engine is measured
 * against. The same arithmetic as on bytes, only never rounded, so the two
 * agree to the bytes' rounding; and the bytes' results are as they were.
 */

const W = 40;

/** A soft-edged disc, as bytes and as the same values in floats. */
function disc(): { bytes: Alpha; floats: Alpha<Float32Array> } {
  const bytes = new Uint8ClampedArray(W * W);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const d = Math.hypot(x + 0.5 - 20, y + 0.5 - 18);
      bytes[y * W + x] = Math.max(0, Math.min(1, 9.5 - d)) * 255;
    }
  }
  return {
    bytes: { data: bytes, width: W, height: W },
    floats: { data: Float32Array.from(bytes), width: W, height: W },
  };
}

/** The largest difference between two alphas' values. */
function farthest(a: Alpha<Uint8ClampedArray | Float32Array>, b: typeof a) {
  let max = 0;
  for (let i = 0; i < a.data.length; i++) {
    max = Math.max(max, Math.abs(a.data[i] - b.data[i]));
  }
  return max;
}

const shadow: ShadowStyle = {
  color: '#000000',
  opacity: 100,
  angle: 120,
  distance: 2,
  size: 4,
  spread: 20,
  blend: 'source-over',
  contour: 'cone',
};

describe('style masks on floats', () => {
  it('keeps floats floats and bytes bytes', () => {
    const { bytes, floats } = disc();
    expect(isFloat(grow(floats, 2).data)).toBe(true);
    expect(isFloat(grow(bytes, 2).data)).toBe(false);
    expect(blankLike(floats.data, 3)).toBeInstanceOf(Float32Array);
    expect(blankLike(bytes.data, 3)).toBeInstanceOf(Uint8ClampedArray);
  });

  it('grows and shrinks unrounded: a pixel covered by how much the grown shape reaches', () => {
    const { bytes, floats } = disc();
    const grown = grow(floats, 2.3);
    // Some edge pixel is covered by part of a level.
    expect([...grown.data].some((v) => v > 0 && v < 255 && v % 1 !== 0)).toBe(
      true,
    );
    expect(farthest(grown, grow(bytes, 2.3))).toBeLessThanOrEqual(0.5);
    expect(
      farthest(shrink(floats, 1.6), shrink(bytes, 1.6)),
    ).toBeLessThanOrEqual(0.5);
  });

  it('matches the byte masks to their rounding', () => {
    const { bytes, floats } = disc();
    // Six box blur passes round on bytes, a level at most each.
    expect(
      farthest(
        dropShadowMask(floats, shadow, 1),
        dropShadowMask(bytes, shadow, 1),
      ),
    ).toBeLessThanOrEqual(6);
    const glow: GlowStyle = {
      color: '#ffffff',
      opacity: 100,
      size: 3,
      spread: 10,
      blend: 'screen',
      contour: 'linear',
      precise: true,
      range: 30,
    };
    expect(
      farthest(outerGlowMask(floats, glow, 1), outerGlowMask(bytes, glow, 1)),
    ).toBeLessThanOrEqual(1);
    const inner = { ...glow, precise: false, source: 'center' as const };
    expect(
      farthest(innerGlowMask(floats, inner, 1), innerGlowMask(bytes, inner, 1)),
    ).toBeLessThanOrEqual(6);
  });

  it('runs floats through the contour itself, not its table of levels', () => {
    const data = Float32Array.of(0, 0.4, 100.25, 255);
    const out = contoured({ data, width: 4, height: 1 }, 'gaussian');
    const curve = contourCurve('gaussian');
    for (let i = 0; i < 4; i++) {
      expect(out.data[i]).toBeCloseTo(curve(data[i] / 255) * 255, 4);
    }
  });

  it('caps a low range at full, as bytes do', () => {
    const data = Float32Array.of(0, 100, 200);
    expect([...ranged({ data, width: 3, height: 1 }, 25).data]).toEqual([
      0, 200, 255,
    ]);
  });

  it('keeps a mask within the shape by their product, unrounded', () => {
    const mask = { data: Float32Array.of(255, 100), width: 2, height: 1 };
    const alpha = { data: Float32Array.of(51, 127), width: 2, height: 1 };
    const kept = within(mask, alpha).data;
    expect(kept[0]).toBeCloseTo(51, 5);
    expect(kept[1]).toBeCloseTo((100 * 127) / 255, 4);
  });

  it('colors a glow from a gradient at any place along it', () => {
    const mask = { data: Float32Array.of(255, 127.5, 4), width: 3, height: 1 };
    const pixels = glowPixels(mask, (t) => [t * 255, 0, 0, 255], 0, 0, 0);
    // At the edge the gradient's start; half faded half way along; faint at the end.
    expect(pixels[0]).toBeCloseTo(0, 5);
    expect(pixels[4]).toBeCloseTo(127.5, 3);
    expect(pixels[11]).toBeCloseTo(255 * (4 / 8), 3);
  });

  it('lights a bevel and folds satin on floats as on bytes', () => {
    const { bytes, floats } = disc();
    const bevel: BevelStyle = {
      kind: 'inner',
      technique: 'chisel',
      depth: 100,
      down: false,
      size: 3,
      soften: 0,
      angle: 120,
      altitude: 30,
      highlightColor: '#ffffff',
      highlightOpacity: 75,
      shadowColor: '#000000',
      shadowOpacity: 75,
      highlightBlend: 'screen',
      shadowBlend: 'multiply',
      contour: 'linear',
      gloss: 'linear',
    };
    const f = bevelMasks(floats, bevel, 1);
    const b = bevelMasks(bytes, bevel, 1);
    expect(farthest(f.highlight, b.highlight)).toBeLessThanOrEqual(0.5);
    expect(farthest(f.shadow, b.shadow)).toBeLessThanOrEqual(0.5);
    const satin = {
      color: '#000000',
      opacity: 50,
      blend: 'multiply',
      angle: 19,
      distance: 2,
      size: 2,
      invert: true,
    };
    expect(
      farthest(satinMask(floats, satin, 1), satinMask(bytes, satin, 1)),
    ).toBeLessThanOrEqual(6);
  });
});
