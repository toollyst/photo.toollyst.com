import { describe, expect, it } from 'vitest';

import { linearOfOklab, oklabOf } from '../../../src/core/color/color-space';
import {
  colorAt,
  gradientStops,
  paintAt,
  paintStopValues,
} from '../../../src/core/paint/paint-geometry';
import {
  mapSmooth,
  paintSmooth,
} from '../../../src/core/paint/smooth-gradient';

const light = (v: number) =>
  v <= 0.04045 * 255 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4;
const level = (c: number) =>
  255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const rgb = (hex: string) =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** The mean of a channel over a box of a picture. */
const meanOf = (
  data: ArrayLike<number>,
  width: number,
  [x0, y0, side]: number[],
  channel: number,
) => {
  let sum = 0;
  for (let y = y0; y < y0 + side; y++) {
    for (let x = x0; x < x0 + side; x++) {
      sum += data[(y * width + x) * 4 + channel];
    }
  }
  return sum / side ** 2;
};
/** The longest run of one value across a row. */
const longestRun = (data: ArrayLike<number>, width: number, y: number) => {
  let [longest, run] = [1, 1];
  for (let x = 1; x < width; x++) {
    const [now, before] = [(y * width + x) * 4, (y * width + x - 1) * 4];
    run = data[now] === data[before] ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  return longest;
};

describe('colors between, even to the eye', () => {
  it('go through the middle the eye sees, not the numbers’', () => {
    for (const [from, to] of [
      ['#0000ff', '#ffff00'],
      ['#ff0000', '#00ffff'],
      ['#102040', '#f0d0a0'],
    ]) {
      const [a, b] = [from, to].map((hex) => {
        const [r, g, c] = rgb(hex).map(light);
        const lab = [0, 0, 0];
        oklabOf(r, g, c, lab);
        return lab;
      });
      const out = [0, 0, 0];
      linearOfOklab(
        (a[0] + b[0]) / 2,
        (a[1] + b[1]) / 2,
        (a[2] + b[2]) / 2,
        out,
      );
      const middle = out.map((c) => level(Math.min(1, Math.max(0, c))));
      const stops = gradientStops(from, [], to, 'even');
      const shown = paintAt(paintStopValues(stops), 0.5);
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(shown[c] * 255 - middle[c])).toBeLessThan(0.1);
      }
      expect(stops[0].color).toBe(from);
      expect(stops.at(-1)?.color).toBe(to);
      // What a canvas or an SVG mixes of their rounded colors is within a level.
      rgb(colorAt(stops, 0.5)).forEach((v, c) => {
        expect(Math.abs(v - middle[c])).toBeLessThanOrEqual(1);
      });
    }
  });

  it('leave what fades to clear, a change at once, and a gradient of before as they are', () => {
    const plain = gradientStops('#123456', [], 'transparent');
    expect(gradientStops('#123456', [], 'transparent', 'even')).toEqual(plain);
    const between = [
      { at: 50, color: '#ff0000' },
      { at: 50, color: '#0000ff' },
    ];
    const hard = gradientStops('#ff0000', between, '#0000ff', 'even');
    expect(hard).toEqual(gradientStops('#ff0000', between, '#0000ff'));
    expect(gradientStops('#000000', [], '#ffffff')).toHaveLength(2);
  });
});

describe('a gradient with no bands', () => {
  const WIDTH = 2000;
  const truth = (from: number, to: number, x: number) =>
    from + ((to - from) * x) / WIDTH;
  const painted = (from: string, to: string) => {
    const data = new Uint8ClampedArray(WIDTH * 64 * 4);
    paintSmooth(data, WIDTH, 64, (x) => x / WIDTH, gradientStops(from, [], to));
    return data;
  };

  it('is the true color on average, with no run of one level', () => {
    // A night sky: eight levels over the whole width.
    const data = painted('#0a0c14', '#12162a');
    for (let x = 0; x + 64 <= WIDTH; x += 64) {
      for (let c = 0; c < 3; c++) {
        const want = truth(rgb('#0a0c14')[c], rgb('#12162a')[c], x + 32);
        const mean = meanOf(data, WIDTH, [x, 0, 64], c);
        expect(Math.abs(mean - want)).toBeLessThan(0.1);
      }
    }
    // As plain levels one run is 250 px.
    expect(longestRun(data, WIDTH, 20)).toBeLessThan(100);
  });

  it('fading to clear, comes to the true color times how much shows', () => {
    const data = painted('#ff6a3d', 'transparent');
    for (let x = 0; x + 64 <= WIDTH; x += 320) {
      const a = 1 - (x + 32) / WIDTH;
      expect(
        Math.abs(meanOf(data, WIDTH, [x, 0, 64], 3) - 255 * a),
      ).toBeLessThan(0.1);
      // As the canvas keeps it.
      const kept = data.slice();
      for (let i = 0; i < kept.length; i += 4) {
        for (let c = 0; c < 3; c++) {
          kept[i + c] = Math.round((kept[i + c] * kept[i + 3]) / 255);
        }
      }
      for (let c = 0; c < 3; c++) {
        const mean = meanOf(kept, WIDTH, [x, 0, 64], c);
        expect(Math.abs(mean - rgb('#ff6a3d')[c] * a)).toBeLessThan(0.1);
      }
    }
  });

  it('colors a picture by how light it is, its levels between kept', () => {
    const side = 64;
    const data = new Uint8ClampedArray(side * side * 4);
    for (let i = 0; i < data.length; i += 4) data.set([100, 100, 100, 77], i);
    mapSmooth(
      data,
      side,
      (r) => r / 255,
      gradientStops('#101010', [], '#303030'),
    );
    const want = 16 + (32 * 100) / 255;
    expect(Math.abs(meanOf(data, side, [0, 0, side], 0) - want)).toBeLessThan(
      0.05,
    );
    expect(data[3]).toBe(77);
  });
});
