import { describe, expect, it } from 'vitest';

import { boxSizesFor } from '../../src/core/pixels/box-blur';
import { type LayerKind, layerSpecs } from '../../src/layers';
import { gpuReach } from '../../src/layers/gpu-reach';
import { gaussianReach } from '../../src/render/gpu/blur';
import { defaultsOf } from '../../src/schema';

/*
 * Each GPU renderer's reach (P7's seam for G11's tiles): how far its
 * result at a pixel reads its input, from its settings, scale and size.
 * Every kind answers; a number only where the renderer was proven to read
 * no further.
 */

const SIZE = { width: 1200, height: 800 };

const reachOf = (
  kind: LayerKind,
  values: Record<string, unknown> = {},
  scale = 1,
  size = SIZE,
) =>
  gpuReach(
    kind,
    { ...defaultsOf(layerSpecs[kind].props), ...values },
    scale,
    size,
  );

describe('how far a GPU renderer reads', () => {
  it('answers for every kind: none, a whole number of pixels, or the whole picture', () => {
    for (const kind of Object.keys(layerSpecs) as LayerKind[]) {
      const reach = reachOf(kind);
      if (reach === 'whole') continue;
      expect(Number.isInteger(reach), kind).toBe(true);
      expect(reach, kind).toBeGreaterThanOrEqual(0);
    }
    // A board is the pipeline's own work, not a renderer's.
    expect(reachOf('board')).toBe('whole');
  });

  it('is the pixel alone for a color change, and the whole picture for geometry, statistics and models', () => {
    for (const kind of ['curve', 'exposure', 'hue', 'lut', 'encode'] as const) {
      expect(reachOf(kind), kind).toBe(0);
    }
    for (const kind of [
      'crop',
      'resize',
      'transform',
      'equalize',
      'match',
      'cutout',
      'liquify',
    ] as const) {
      expect(reachOf(kind), kind).toBe('whole');
    }
    expect(reachOf('levels', { auto: true })).toBe('whole');
    expect(reachOf('levels', { auto: false })).toBe(0);
  });

  it('is a Gaussian’s three boxes together', () => {
    expect(gaussianReach(0.2)).toBe(0);
    // Boxes one pixel wide: nothing round it.
    expect(gaussianReach(0.5)).toBe(0);
    for (const sigma of [2, 7.3, 40]) {
      const boxes = boxSizesFor(sigma).map((size) => (size - 1) / 2);
      expect(gaussianReach(sigma)).toBe(boxes.reduce((a, b) => a + b, 0));
      // About three sigmas, as a Gaussian's support is.
      expect(gaussianReach(sigma)).toBeGreaterThanOrEqual(
        Math.floor(2 * sigma),
      );
      expect(gaussianReach(sigma)).toBeLessThanOrEqual(
        Math.ceil(3 * sigma) + 3,
      );
    }
  });

  it('grows with a blur’s radius, a share of the short side, and with the scale for pixel radii', () => {
    const at = (radius: number, size = SIZE) =>
      reachOf('blur', { method: 'gaussian', radius }, 1, size);
    // 2% of the 800 px side: sigma 16.
    expect(at(2)).toBe(gaussianReach(16));
    expect(at(4)).toBeGreaterThan(at(2) as number);
    // The same share of a smaller preview reads less.
    expect(at(2, { width: 600, height: 400 })).toBe(gaussianReach(8));
    expect(reachOf('blur', { method: 'box', radius: 1 })).toBe(8);
    expect(reachOf('blur', { method: 'spin' })).toBe('whole');
    expect(reachOf('blur', { method: 'lens' })).toBe('whole');

    expect(reachOf('high-pass', { radius: 10 }, 0.5)).toBe(gaussianReach(5));
    expect(reachOf('median', { method: 'median', radius: 3 }, 2)).toBe(6);
    expect(reachOf('median', { method: 'despeckle' })).toBe(1);
    expect(reachOf('deinterlace')).toBe(1);
    expect(reachOf('custom', { kernel: '0 -1 0 -1 5 -1 0 -1 0' })).toBe(1);
  });

  it('takes Smart Sharpen’s masks and noise into its reach, and a blur it removes as the whole', () => {
    const plain = reachOf('sharpen', {
      remove: 'gaussian',
      amount: 100,
      radius: 4,
      masking: 0,
      noise: 0,
      shadowFade: 0,
      highlightFade: 0,
    });
    expect(plain).toBe(gaussianReach(4));
    const masked = reachOf('sharpen', {
      remove: 'gaussian',
      amount: 100,
      radius: 4,
      masking: 50,
      noise: 0,
      shadowFade: 30,
      highlightFade: 0,
    });
    expect(masked).toBe(1 + gaussianReach(8));
    expect(reachOf('sharpen', { amount: 0 })).toBe(0);
    expect(reachOf('sharpen', { remove: 'lens', amount: 100 })).toBe('whole');
  });

  it('reads Shadows/Highlights’ area by its radius of the long side, and nothing more for whites and blacks alone', () => {
    expect(reachOf('tone', { shadows: 40, highlights: 0, radius: 2 })).toBe(
      gaussianReach(24),
    );
    expect(
      reachOf('tone', { shadows: 0, highlights: 0, whites: 30, radius: 2 }),
    ).toBe(0);
  });
});
