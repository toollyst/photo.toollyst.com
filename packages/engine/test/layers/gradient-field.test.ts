import { describe, expect, it } from 'vitest';
import { fieldAt } from '../../src/core/paint/gradient-field';
import { gradientLayerField } from '../../src/layers/gradient/field';

const values = { shape: 'linear', angle: 90, x: 20, y: 70, reach: 50 };
const W = 400;
const H = 300;

describe('the gradient layer’s field', () => {
  it('runs a linear gradient through the middle over reach of half the diagonal', () => {
    const field = gradientLayerField(values, W, H);
    expect(field).toMatchObject({ cx: 200, cy: 150, direction: 0 });
    // 50 % of half the 500 px diagonal each way: 125 px.
    expect(field.length).toBeCloseTo(125);
    expect(fieldAt(field, 75, 150)).toBeCloseTo(0);
    expect(fieldAt(field, 200, 0)).toBeCloseTo(0.5);
    expect(fieldAt(field, 325, 20)).toBeCloseTo(1);
  });

  it('moves the middle of a linear one by shares of the shorter side', () => {
    const field = gradientLayerField({ ...values, moveX: 10, moveY: -5 }, W, H);
    expect(field).toMatchObject({ cx: 230, cy: 135 });
  });

  it('turns with the angle as the canvas does, from the top at 0°', () => {
    const field = gradientLayerField({ ...values, angle: 0 }, W, H);
    expect(field.direction).toBeCloseTo(-Math.PI / 2);
    expect(fieldAt(field, 200, 150 + 125)).toBeCloseTo(0);
    expect(fieldAt(field, 200, 150 - 125)).toBeCloseTo(1);
  });

  it('grows radial, angle and diamond gradients from their center over reach of the diagonal', () => {
    for (const shape of ['radial', 'angle', 'diamond']) {
      const field = gradientLayerField({ ...values, shape }, W, H);
      expect(field).toMatchObject({ shape, cx: 80, cy: 210 });
      expect(field.length).toBeCloseTo(250);
    }
    const radial = gradientLayerField({ ...values, shape: 'radial' }, W, H);
    expect(fieldAt(radial, 80 + 125, 210)).toBeCloseTo(0.5);
  });

  it('reflects through the middle over reach of half the diagonal', () => {
    const field = gradientLayerField({ ...values, shape: 'reflected' }, W, H);
    expect(field).toMatchObject({ cx: 200, cy: 150 });
    expect(fieldAt(field, 200 - 62.5, 150)).toBeCloseTo(0.5);
    expect(fieldAt(field, 200 + 62.5, 150)).toBeCloseTo(0.5);
  });
});
