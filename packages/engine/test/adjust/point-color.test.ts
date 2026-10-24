import { describe, expect, it } from 'vitest';

import {
  movesColor,
  pointColorFunction,
  pointColorMove,
} from '../../src/adjust/point-color';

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

  it('gives a gray none of a change of hue or saturation, as the shader does', () => {
    // A gray picked, so grays are in range: they stay gray, lightened.
    const gray = { ...point, color: '#808080', hue: 90, saturation: 60 };
    const move = pointColorMove({ ...gray, lightness: 30 });
    // Linear light, all within the range of the picked gray.
    for (const v of [0.05, 0.1, 0.2, 0.4]) {
      const out = move([v, v, v]);
      expect(out).not.toBeNull();
      const [r, g, b] = out as number[];
      expect(Math.abs(r - g) + Math.abs(g - b)).toBeLessThan(1e-6);
    }
    // Lightness still moves it; hue and saturation alone leave it be.
    const [lit] = move([0.2, 0.2, 0.2]) as number[];
    expect(lit).toBeGreaterThan(0.2);
    (pointColorMove(gray)([0.2, 0.2, 0.2]) as number[]).forEach((v) => {
      expect(v).toBeCloseTo(0.2, 6);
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
