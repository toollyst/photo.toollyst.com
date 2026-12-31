import { describe, expect, it } from 'vitest';
import {
  fieldAt,
  type GradientField,
  paintField,
} from '../../../src/core/paint/gradient-field';

const at = (shape: GradientField['shape'], direction = 0): GradientField => ({
  shape,
  cx: 50,
  cy: 50,
  direction,
  length: 40,
});

describe('gradients the canvas has no paint for', () => {
  it('angle sweeps once round the center from its direction, clockwise', () => {
    const field = at('angle');
    expect(fieldAt(field, 90, 50)).toBeCloseTo(0);
    expect(fieldAt(field, 50, 90)).toBeCloseTo(0.25);
    expect(fieldAt(field, 10, 50)).toBeCloseTo(0.5);
    expect(fieldAt(field, 50, 10)).toBeCloseTo(0.75);
    // Started straight down: down is its start.
    expect(fieldAt(at('angle', Math.PI / 2), 50, 90)).toBeCloseTo(0);
  });

  it('reflected is the same either side of its middle', () => {
    const field = at('reflected');
    expect(fieldAt(field, 50, 0)).toBe(0);
    expect(fieldAt(field, 70, 50)).toBeCloseTo(0.5);
    expect(fieldAt(field, 30, 50)).toBeCloseTo(0.5);
    expect(fieldAt(field, 100, 50)).toBe(1);
  });

  it('diamond grows as squares turned to its direction', () => {
    const field = at('diamond');
    expect(fieldAt(field, 70, 50)).toBeCloseTo(0.5);
    expect(fieldAt(field, 60, 60)).toBeCloseTo(0.5);
    expect(fieldAt(field, 50, 30)).toBeCloseTo(0.5);
    // Turned 45°: its corners now on the diagonals.
    const turned = at('diamond', Math.PI / 4);
    expect(
      fieldAt(turned, 50 + 20 / Math.SQRT2, 50 + 20 / Math.SQRT2),
    ).toBeCloseTo(0.5);
  });

  it('paints each pixel the ramp color at its place', () => {
    const ramp = new Uint8ClampedArray(256 * 4);
    for (let i = 0; i < 256; i++) ramp.set([i, 0, 255 - i, 255], i * 4);
    const data = new Uint8ClampedArray(100 * 100 * 4);
    paintField(data, 100, 100, at('reflected'), ramp);
    const pixel = (x: number, y: number) => [
      ...data.subarray((y * 100 + x) * 4, (y * 100 + x) * 4 + 4),
    ];
    expect(pixel(49, 10)[0]).toBeLessThan(5);
    expect(pixel(99, 10)).toEqual([255, 0, 0, 255]);
    expect(pixel(10, 10)[0]).toBe(pixel(89, 10)[0]);
  });
});
