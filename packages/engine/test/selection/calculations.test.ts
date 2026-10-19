import { describe, expect, it } from 'vitest';

import { calculate } from '../../src/selection/calculations';

const bytes = (...values: number[]) => Uint8ClampedArray.from(values);

describe('Calculations', () => {
  it('blends the source onto the base by its mode', () => {
    const source = bytes(255, 0, 128, 255);
    const base = bytes(255, 255, 128, 0);
    expect([...calculate(source, base, 'multiply')]).toEqual([255, 0, 64, 0]);
    expect([...calculate(source, base, 'screen')]).toEqual([
      255, 255, 192, 255,
    ]);
    expect([...calculate(source, base, 'difference')]).toEqual([
      0, 255, 0, 255,
    ]);
    expect([...calculate(source, base, 'subtract')]).toEqual([0, 255, 0, 0]);
    expect([...calculate(source, base, 'add')]).toEqual([255, 255, 255, 255]);
    expect([...calculate(source, base, 'lighten')]).toEqual([
      255, 255, 128, 255,
    ]);
  });

  it('takes the opacity as a share of the blend over the base', () => {
    const source = bytes(255);
    const base = bytes(0);
    expect([...calculate(source, base, 'normal', 50)]).toEqual([128]);
    expect([...calculate(source, base, 'normal', 0)]).toEqual([0]);
  });

  it('lightens or darkens the base by the source in overlay and soft light', () => {
    const base = bytes(128, 128);
    const source = bytes(0, 255);
    const [darker, lighter] = calculate(source, base, 'soft-light');
    expect(darker).toBeLessThan(128);
    expect(lighter).toBeGreaterThan(128);
    expect([...calculate(bytes(128), bytes(128), 'overlay')]).toEqual([128]);
  });
});
