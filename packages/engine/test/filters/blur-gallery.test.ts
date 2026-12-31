import { describe, expect, it } from 'vitest';

import { normalizePins } from '../../src/core/place/pins';
import {
  depthBlurMask,
  fieldIsSlow,
  fieldMask,
  irisMask,
  mixByMask,
  tiltShiftMask,
} from '../../src/filters/blur-gallery';

describe('Blur Gallery', () => {
  const zone = { cx: 50, cy: 50, sharp: 10, fade: 20, angle: 0 };

  it('keeps a band sharp and blurs more away from it', () => {
    const mask = tiltShiftMask(100, 100, zone);
    const at = (x: number, y: number) => mask[y * 100 + x];
    expect(at(10, 50)).toBe(0);
    expect(at(90, 55)).toBe(0);
    expect(at(50, 70)).toBeCloseTo(0.5, 1);
    expect(at(50, 95)).toBe(1);
    expect(at(50, 5)).toBe(1);
    // Turned a quarter: the band runs down.
    const turned = tiltShiftMask(100, 100, { ...zone, angle: 90 });
    expect(turned[95 * 100 + 50]).toBe(0);
    expect(turned[50 * 100 + 95]).toBe(1);
  });

  it('keeps an ellipse sharp, wider when stretched', () => {
    const round = irisMask(100, 100, zone, 1);
    expect(round[50 * 100 + 50]).toBe(0);
    expect(round[50 * 100 + 95]).toBe(1);
    const wide = irisMask(100, 100, zone, 4);
    // Twice as wide, half as tall.
    expect(wide[50 * 100 + 68]).toBe(0);
    expect(wide[60 * 100 + 50]).toBeGreaterThan(0);
  });

  it('mixes the copies by the mask, smoothly', () => {
    const sharp = Uint8ClampedArray.from([0, 0, 0, 255, 0, 0, 0, 255]);
    const middle = Uint8ClampedArray.from([
      100, 100, 100, 255, 100, 100, 100, 255,
    ]);
    const full = Uint8ClampedArray.from([
      200, 200, 200, 255, 200, 200, 200, 255,
    ]);
    const out = mixByMask([sharp, middle, full], Float32Array.from([0.25, 1]));
    expect([...out.slice(0, 4)]).toEqual([50, 50, 50, 255]);
    expect([...out.slice(4, 8)]).toEqual([200, 200, 200, 255]);
  });
});

describe('Field Blur', () => {
  it('is each pin’s blur at it and passes smoothly between', () => {
    const pins = [
      { x: 0.1, y: 0.5, blur: 0 },
      { x: 0.9, y: 0.5, blur: 100 },
    ];
    const mask = fieldMask(100, 20, pins);
    const at = (x: number) => mask[10 * 100 + x];
    expect(at(10)).toBeCloseTo(0, 2);
    expect(at(90)).toBeCloseTo(1, 2);
    expect(at(50)).toBeCloseTo(0.5, 1);
    expect(at(30)).toBeLessThan(at(50));
    expect(at(70)).toBeGreaterThan(at(50));
    // One pin: the same blur everywhere; none: sharp.
    expect(new Set(fieldMask(10, 10, [{ x: 0.2, y: 0.2, blur: 60 }]))).toEqual(
      new Set([Math.fround(0.6)]),
    );
    expect(Math.max(...fieldMask(10, 10, []))).toBe(0);
  });

  it('keeps pins where they are, off the picture too, and every one of them', () => {
    expect(
      normalizePins([{ x: -8.5, y: 0.1234567, blur: 140 }, { x: 0.5 }, 'pin']),
    ).toEqual([{ x: -8.5, y: 0.123457, blur: 100 }]);
    const many = Array.from({ length: 300 }, () => ({ x: 0, y: 0, blur: 0 }));
    expect(normalizePins(many)).toHaveLength(300);
  });

  it('is the mask as defined, with many pins', () => {
    const pins = Array.from({ length: 200 }, (_, k) => ({
      x: ((k * 37) % 101) / 100,
      y: ((k * 61) % 97) / 96,
      blur: (k * 13) % 101,
    }));
    const [width, height] = [41, 29];
    const mask = fieldMask(width, height, pins);
    const near = (Math.min(width, height) * 0.002) ** 2;
    let off = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let sum = 0;
        let weights = 0;
        for (const pin of pins) {
          const d =
            (x + 0.5 - pin.x * width) ** 2 + (y + 0.5 - pin.y * height) ** 2;
          const w = 1 / Math.max(near, d);
          sum += (pin.blur / 100) * w;
          weights += w;
        }
        off = Math.max(off, Math.abs(mask[y * width + x] - sum / weights));
      }
    }
    expect(off).toBeLessThan(1e-6);
  });

  it('says when it is slow to work out', () => {
    const pin = { x: 0.5, y: 0.5, blur: 50 };
    expect(fieldIsSlow(1000, 1000, [pin, pin])).toBe(false);
    expect(
      fieldIsSlow(
        6000,
        4000,
        Array.from({ length: 64 }, () => pin),
      ),
    ).toBe(true);
  });
});

describe('Lens Blur by depth', () => {
  // A depth map from 0 at the left to 100 at the right, 11 cells across.
  const depth = {
    width: 11,
    height: 1,
    data: Float32Array.from({ length: 11 }, (_, i) => i * 10),
  };

  it('is sharp near the focal depth and blurs more further from it', () => {
    const mask = depthBlurMask(depth, 110, 1, {
      focus: 0,
      range: 10,
      fade: 40,
    });
    expect(mask[0]).toBe(0);
    // Depth 10 is within the sharp range; 30 is halfway through the fade.
    expect(mask[10]).toBe(0);
    expect(mask[34]).toBeCloseTo(0.5, 1);
    expect(mask[109]).toBe(1);
  });

  it('can keep the far depths sharp instead', () => {
    const mask = depthBlurMask(depth, 11, 1, {
      focus: 100,
      range: 0,
      fade: 50,
    });
    expect(mask[10]).toBe(0);
    expect(mask[0]).toBe(1);
    expect(mask[5]).toBeCloseTo(1, 5);
    expect(mask[8]).toBeGreaterThan(0);
    expect(mask[8]).toBeLessThan(0.5);
  });
});
