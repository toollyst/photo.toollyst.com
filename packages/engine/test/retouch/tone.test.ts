import { describe, expect, it } from 'vitest';

import { rangeWeight, toneBrush } from '../../src/retouch/tone';

const pixel = (r: number, g: number, b: number) =>
  Uint8ClampedArray.from([r, g, b, 255]);

describe('toneBrush', () => {
  it('dodges lighter and burns darker, most in the range asked for', () => {
    const dodged = pixel(128, 128, 128);
    toneBrush(dodged, 'dodge', 'midtones', 1);
    expect(dodged[0]).toBeGreaterThan(180);
    const burned = pixel(128, 128, 128);
    toneBrush(burned, 'burn', 'midtones', 1);
    expect(burned[0]).toBeLessThan(80);
    // Lightening shadows leaves white alone; darkening highlights, black.
    const white = pixel(255, 255, 255);
    toneBrush(white, 'dodge', 'shadows', 1);
    expect(white[0]).toBe(255);
    const black = pixel(10, 10, 10);
    toneBrush(black, 'burn', 'highlights', 1);
    expect(black[0]).toBe(10);
  });

  it('takes color out or adds it', () => {
    const gray = pixel(200, 100, 50);
    toneBrush(gray, 'desaturate', 'midtones', 1);
    expect(gray[0]).toBe(gray[1]);
    expect(gray[1]).toBe(gray[2]);
    const vivid = pixel(150, 100, 90);
    toneBrush(vivid, 'saturate', 'midtones', 0.5);
    expect(vivid[0] - vivid[2]).toBeGreaterThan(80);
  });

  it('changes nothing at no strength', () => {
    const same = pixel(30, 140, 220);
    toneBrush(same, 'burn', 'midtones', 0);
    expect([...same]).toEqual([30, 140, 220, 255]);
  });

  it('weighs tones by range', () => {
    expect(rangeWeight('shadows', 0)).toBe(1);
    expect(rangeWeight('highlights', 1)).toBe(1);
    expect(rangeWeight('midtones', 0.5)).toBe(1);
    expect(rangeWeight('midtones', 0)).toBe(0);
  });
});
