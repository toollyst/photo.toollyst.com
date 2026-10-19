import { describe, expect, it } from 'vitest';

import { movesColor, pointColorFunction } from '../../src/adjust/point-color';

const ORANGE = [200 / 255, 100 / 255, 50 / 255];
const BLUE = [40 / 255, 80 / 255, 200 / 255];
const GRAY = [0.5, 0.5, 0.5];

const point = {
  color: '#c86432',
  hue: 0,
  saturation: 0,
  lightness: 0,
  range: 50,
};

describe('pointColorFunction', () => {
  it('changes nothing at zero', () => {
    expect(movesColor(point)).toBe(false);
    const f = pointColorFunction(point);
    for (const rgb of [ORANGE, BLUE, GRAY])
      f(rgb).forEach((v, i) => {
        expect(v).toBeCloseTo(rgb[i], 2);
      });
  });

  it('takes the picked color out and leaves far colors alone', () => {
    const f = pointColorFunction({ ...point, saturation: -100 });
    const [r, g, b] = f(ORANGE);
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(0.02);
    f(BLUE).forEach((v, i) => {
      expect(v).toBeCloseTo(BLUE[i], 3);
    });
    // Gray has no color to take out: only rounded to a byte.
    f(GRAY).forEach((v, i) => {
      expect(v).toBeCloseTo(GRAY[i], 2);
    });
  });

  it('turns its hue and reaches further with a wider range', () => {
    const near = [215 / 255, 120 / 255, 40 / 255];
    const narrow = pointColorFunction({ ...point, hue: 120, range: 0 })(near);
    const wide = pointColorFunction({ ...point, hue: 120, range: 100 })(near);
    const moved = (rgb: number[]) =>
      Math.hypot(...rgb.map((v, i) => v - near[i]));
    expect(moved(wide)).toBeGreaterThan(moved(narrow));
    // Turned towards green: green now above red.
    const [r, g] = pointColorFunction({ ...point, hue: 120 })(ORANGE);
    expect(g).toBeGreaterThan(r);
  });
});
