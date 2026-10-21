import { describe, expect, it } from 'vitest';
import { exposePixels, exposureTable } from '../../src/adjust/exposure';

const NEUTRAL = { exposure: 0, offset: 0, gamma: 1 };

describe('the Exposure adjustment', () => {
  it('changes nothing at its defaults', () => {
    const table = exposureTable(NEUTRAL);
    for (let v = 0; v < 256; v++) expect(table[v]).toBe(v);
  });

  it('doubles the light a stop: middle gray to about 0.37 in sRGB', () => {
    const table = exposureTable({ ...NEUTRAL, exposure: 1 });
    // 118 is 18% gray; 36% light is about 163.
    expect(Math.abs(table[118] - 163)).toBeLessThanOrEqual(1);
    expect(table[0]).toBe(0);
    expect(table[255]).toBe(255);
  });

  it('moves the shadows with an offset, the highlights hardly', () => {
    const table = exposureTable({ ...NEUTRAL, offset: 0.02 });
    expect(table[10] - 10).toBeGreaterThan(25);
    expect(table[230] - 230).toBeLessThan(5);
    const deeper = exposureTable({ ...NEUTRAL, offset: -0.02 });
    expect(deeper[30]).toBe(0);
  });

  it('lifts the midtones with a gamma above 1, and keeps a color’s hue', () => {
    const table = exposureTable({ ...NEUTRAL, gamma: 2 });
    expect(table[118]).toBeGreaterThan(170);
    expect(table[0]).toBe(0);
    expect(table[255]).toBe(255);
    const data = new Uint8ClampedArray([200, 100, 50, 255]);
    exposePixels(data, { ...NEUTRAL, exposure: -1 });
    expect(data[0]).toBeGreaterThan(data[1]);
    expect(data[1]).toBeGreaterThan(data[2]);
    expect(data[3]).toBe(255);
  });
});
