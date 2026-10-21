import { describe, expect, it } from 'vitest';
import { vignettePixels } from '../../src/adjust/vignette';

const W = 64;
const H = 48;
const SETTINGS = {
  amount: 100,
  size: 30,
  softness: 50,
  roundness: 0,
  highlights: 0,
};

const filled = (rgb: number[]) => {
  const data = new Uint8ClampedArray(W * H * 4);
  for (let p = 0; p < W * H; p++) data.set([...rgb, 255], p * 4);
  return data;
};
const pixel = (data: Uint8ClampedArray, x: number, y: number) =>
  Array.from(data.slice((y * W + x) * 4, (y * W + x) * 4 + 3));

describe('the vignette’s highlight and color priority', () => {
  it('darkens a white corner by stops and leaves the middle as it was', () => {
    for (const style of ['highlight', 'color'] as const) {
      const data = filled([255, 255, 255]);
      vignettePixels(data, W, H, style, SETTINGS);
      expect(pixel(data, W / 2, H / 2)).toEqual([255, 255, 255]);
      // Three stops down in linear light: about 99, not black.
      const [corner] = pixel(data, 0, 0);
      expect(corner).toBeGreaterThan(80);
      expect(corner).toBeLessThan(120);
    }
  });

  it('lightens a saturated corner: highlight priority clips it toward white, color priority keeps its color', () => {
    const settings = { ...SETTINGS, amount: -100 };
    const highlight = filled([200, 60, 40]);
    vignettePixels(highlight, W, H, 'highlight', settings);
    const color = filled([200, 60, 40]);
    vignettePixels(color, W, H, 'color', settings);
    const [hr, hg, hb] = pixel(highlight, 0, 0);
    expect(hr).toBe(255);
    expect(hg).toBeGreaterThan(140);
    const [cr, cg, cb] = pixel(color, 0, 0);
    expect(cr).toBe(255);
    // The same ratios in linear light as before: still a strong red.
    expect(cg).toBeLessThan(90);
    expect(cb).toBeLessThan(cg);
    expect(hb).toBeLessThan(hg);
  });

  it('keeps bright spots bright with Highlights, and darkens the rest', () => {
    const data = filled([250, 250, 250]);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W / 2; x++) data.set([60, 60, 60], (y * W + x) * 4);
    }
    vignettePixels(data, W, H, 'highlight', { ...SETTINGS, highlights: 100 });
    expect(pixel(data, W - 1, 0)[0]).toBeGreaterThan(240);
    expect(pixel(data, 0, 0)[0]).toBeLessThan(30);
  });
});
