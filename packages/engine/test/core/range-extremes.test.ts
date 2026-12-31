import { describe, expect, it } from 'vitest';

import { getLayerSpec, MAX_CANVAS } from '../../src';
import { boxBlur, boxMean } from '../../src/core/pixels/box-blur';
import { apertureBlur } from '../../src/filters/aperture';
import {
  boxBlurPlanes,
  lensBlur,
  motionSteps,
  smartBlur,
  surfaceBlur,
} from '../../src/filters/blurs';
import { deblurCorrection } from '../../src/filters/deblur';
import type { Planes } from '../../src/filters/planes';
import { borderLayout } from '../../src/layers/border/spec';
import { layerSchema } from '../../src/layers/define';
import { shapePath } from '../../src/layers/shape/to-path';
import { normalizeProps } from '../../src/schema';

/*
 * The pure parts the renderers draw with, at the ends of the ranges
 * RT-180 opened to Photoshop's and Illustrator's: a blur far wider than
 * the picture costs no more than one as wide, a radius under a pixel
 * divides by nothing, a 1000-point star draws.
 */

/** Each value the mean of the box `radius` round it, edges held: the plain sum. */
function plainBoxMean(
  data: Float32Array,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const across = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += data[y * width + Math.min(width - 1, Math.max(0, x + k))];
      }
      across[y * width + x] = sum / (radius * 2 + 1);
    }
  }
  const out = new Float32Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += across[Math.min(height - 1, Math.max(0, y + k)) * width + x];
      }
      out[y * width + x] = sum / (radius * 2 + 1);
    }
  }
  return out;
}

const ramp = (width: number, height: number) =>
  Float32Array.from({ length: width * height }, (_, i) => (i * 37) % 251);

const planes = (width: number, height: number): Planes => ({
  width,
  height,
  data: Float32Array.from({ length: width * height * 4 }, (_, i) =>
    i % 4 === 3 ? 1 : ((i * 13) % 97) / 97,
  ),
});

describe('box blurs wider than the picture', () => {
  it('match the plain sum past both edges', () => {
    const [width, height] = [7, 5];
    for (const radius of [1, 4, 6, 9, 40]) {
      const data = ramp(width, height);
      const want = plainBoxMean(data, width, height, radius);
      boxMean(data, width, height, radius);
      for (let i = 0; i < data.length; i++) {
        expect(data[i]).toBeCloseTo(want[i], 3);
      }
    }
  });

  it('cost what one as wide as the picture costs (no loop over the radius)', () => {
    const data = ramp(64, 64);
    const started = performance.now();
    // Two billion steps if it walked the radius.
    boxMean(data, 64, 64, 1_000_000_000);
    boxBlur(data, 64, 64, 1_000_000_000, 1);
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(data.every(Number.isFinite)).toBe(true);
  });
});

describe('blurs at the ends of their ranges', () => {
  const picture = planes(24, 16);

  it('leave the picture, or blur a pixel round, under a pixel', () => {
    expect(motionSteps(30, 0.08)).toEqual([]);
    expect(lensBlur(picture, 0.08, 0, 255)).toBe(picture);
    expect(apertureBlur(picture, 0.08)).toBe(picture);
    for (const out of [
      boxBlurPlanes(picture, 0.08),
      surfaceBlur(picture, 0.08, 15),
      smartBlur(picture, 0.08, 25, 'high', 'normal'),
    ]) {
      expect(out.data.every(Number.isFinite)).toBe(true);
    }
    const light = Float32Array.from({ length: 24 * 16 }, (_, i) => i % 255);
    for (const shape of [
      { kind: 'lens' as const, radius: 0.1 },
      { kind: 'motion' as const, length: 0.1, angle: 0 },
    ]) {
      expect(
        deblurCorrection(light, 24, 16, shape).every(Number.isFinite),
      ).toBe(true);
    }
  });

  it('blur far past the picture in a bounded time', () => {
    const started = performance.now();
    // 200% of the shorter side, and a radius of a million pixels.
    for (const radius of [32, 1_000_000]) {
      for (const out of [
        boxBlurPlanes(picture, radius),
        surfaceBlur(picture, radius, 15),
        smartBlur(picture, radius, 25, 'high', 'normal'),
        lensBlur(picture, radius, 0, 255),
      ]) {
        expect(out.data.every(Number.isFinite)).toBe(true);
      }
    }
    expect(motionSteps(0, 1_000_000).length).toBeLessThan(25);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});

describe('a border past the largest canvas', () => {
  const props = (given: Record<string, unknown>) =>
    // biome-ignore lint/suspicious/noExplicitAny: the border's own values
    normalizeProps(layerSchema(getLayerSpec('border') as any), given) as any;

  it('grows the canvas to the largest there is, evenly', () => {
    const layout = borderLayout(
      { width: 1080, height: 720 },
      props({ size: 5_000, mode: 'even', bottom: 5_000 }),
    );
    expect(layout).not.toBeNull();
    if (!layout) return;
    expect(layout.width).toBeLessThanOrEqual(MAX_CANVAS);
    expect(layout.height).toBeLessThanOrEqual(MAX_CANVAS);
    // The sides kept even, the picture whole inside.
    expect(layout.x * 2 + 1080).toBe(layout.width);
    expect(layout.y).toBeGreaterThanOrEqual(0);
    expect(layout.y + 720).toBeLessThanOrEqual(layout.height);
  });

  it('pads to a ratio no further than it either', () => {
    const layout = borderLayout(
      { width: 16_000, height: 100 },
      props({ size: 1, mode: 'aspect', aspect: '1:1' }),
    );
    expect(layout?.width).toBeLessThanOrEqual(MAX_CANVAS);
    expect(layout?.height).toBeLessThanOrEqual(MAX_CANVAS);
  });
});

describe('Illustrator’s most points', () => {
  it('draws a 1000-point star and a 1000-sided polygon', () => {
    const size = { width: 1000, height: 1000 };
    const star = shapePath(
      { shape: 'star', points: 1000, depth: 50, radius: 0 },
      size,
    );
    expect(star).toHaveLength(1);
    expect(star[0].points).toHaveLength(2000);
    expect(
      star[0].points.every(
        (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
      ),
    ).toBe(true);
    const rounded = shapePath(
      { shape: 'polygon', points: 1000, depth: 50, radius: 2 },
      size,
    );
    expect(rounded[0].points.length).toBeGreaterThanOrEqual(1000);
    expect(
      rounded[0].points.every(
        (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
      ),
    ).toBe(true);
  });
});
