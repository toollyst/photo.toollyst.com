import { describe, expect, it } from 'vitest';

import {
  averageBlur,
  boxBlurPlanes,
  lensBlur,
  motionBlur,
  motionSteps,
  moved,
  smartBlur,
  spinBlur,
  spinSteps,
  surfaceBlur,
  zoomBlur,
  zoomSteps,
} from '../../src/filters/blurs';
import { fromPlanes, type Planes, toPlanes } from '../../src/filters/planes';

const SIZE = 41;
const C = 20;

/** Black with a white dot (or square) in the middle. */
function dot(half = 0, size = SIZE): Planes {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let p = 0; p < size * size; p++) data[p * 4 + 3] = 255;
  const c = Math.floor(size / 2);
  for (let y = c - half; y <= c + half; y++) {
    for (let x = c - half; x <= c + half; x++) {
      data.set([255, 255, 255], (y * size + x) * 4);
    }
  }
  return toPlanes(data, size, size);
}

const red = (planes: Planes, x: number, y: number) =>
  planes.data[(y * planes.width + x) * 4];

describe('blurs', () => {
  it('motion blur smears along its angle only', () => {
    const across = motionBlur(dot(), 0, 16);
    expect(red(across, C + 6, C)).toBeGreaterThan(5);
    expect(red(across, C - 6, C)).toBeGreaterThan(5);
    expect(red(across, C, C + 6)).toBeLessThan(1);
    const up = motionBlur(dot(), 90, 16);
    expect(red(up, C, C - 6)).toBeGreaterThan(5);
    expect(red(up, C + 6, C)).toBeLessThan(1);
    // Nothing is lost: the dot's light is spread, not dimmed.
    let sum = 0;
    for (let x = 0; x < SIZE; x++) sum += red(across, x, C);
    expect(sum).toBeCloseTo(255, -1);
  });

  it('spin blur turns round the center and leaves it', () => {
    // A dot to the right of the center.
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let p = 0; p < SIZE * SIZE; p++) data[p * 4 + 3] = 255;
    data.set([255, 255, 255], (C * SIZE + C + 12) * 4);
    data.set([255, 255, 255], (C * SIZE + C) * 4);
    const spun = spinBlur(toPlanes(data, SIZE, SIZE), C, C, 40);
    // Spread up and down the circle, not outward.
    expect(red(spun, C + 12, C - 3) + red(spun, C + 12, C + 3)).toBeGreaterThan(
      4,
    );
    expect(red(spun, C + 16, C)).toBeLessThan(1);
    expect(red(spun, C, C)).toBeGreaterThan(200);
  });

  it('zoom blur streaks toward the center', () => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let p = 0; p < SIZE * SIZE; p++) data[p * 4 + 3] = 255;
    data.set([255, 255, 255], (C * SIZE + C + 12) * 4);
    const zoomed = zoomBlur(toPlanes(data, SIZE, SIZE), C, C, 1.4);
    expect(red(zoomed, C + 15, C) + red(zoomed, C + 10, C)).toBeGreaterThan(5);
    expect(red(zoomed, C + 12, C + 4)).toBeLessThan(1);
  });

  it('a smear step reads its two copies the same way round', () => {
    // Each step's copies lie either side of the pixel: moved one way and
    // back the other, a point comes home.
    for (const steps of [
      motionSteps(30, 40),
      spinSteps(SIZE, SIZE, C, C, 40),
      zoomSteps(SIZE, SIZE, 5, 7, 1.4),
    ]) {
      expect(steps.length).toBeGreaterThan(1);
      for (const step of steps) {
        const [x, y] = moved(step, step.plus, 3, 11);
        const back = moved(step, step.minus, x, y);
        expect(back[0]).toBeCloseTo(3, 9);
        expect(back[1]).toBeCloseTo(11, 9);
      }
    }
    // A motion's taps double each step, the last half the length apart.
    const motion = motionSteps(0, 16);
    expect(motion.map((step) => step.plus.t[0] * 2)).toEqual([0.5, 1, 2, 4, 8]);
    expect(motionSteps(0, 0.5)).toEqual([]);
    expect(spinSteps(SIZE, SIZE, C, C, 0)).toEqual([]);
    expect(zoomSteps(SIZE, SIZE, C, C, 1)).toEqual([]);
  });

  it('box blur averages a square', () => {
    const boxed = boxBlurPlanes(dot(), 2);
    expect(red(boxed, C, C)).toBeCloseTo(255 / 25, 0);
    expect(red(boxed, C + 3, C)).toBe(0);
  });

  it('surface blur smooths noise and keeps a hard edge', () => {
    const size = 32;
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const base = x < size / 2 ? 60 : 200;
        const noise = ((x * 7 + y * 13) % 5) * 3;
        data.set(
          [base + noise, base + noise, base + noise, 255],
          (y * size + x) * 4,
        );
      }
    }
    const smooth = surfaceBlur(toPlanes(data, size, size), 3, 25);
    const out = new Uint8ClampedArray(data.length);
    fromPlanes(smooth, out);
    // The noise is gone inside each side…
    const left = [3, 5, 7].map((x) => out[(10 * size + x) * 4]);
    expect(Math.max(...left) - Math.min(...left)).toBeLessThan(4);
    // …and the edge is still a jump.
    expect(
      out[(10 * size + 17) * 4] - out[(10 * size + 14) * 4],
    ).toBeGreaterThan(120);
  });

  it('lens blur spreads a highlight into a bright hexagon', () => {
    const blurred = lensBlur(dot(), 14, 80, 200);
    const plain = lensBlur(dot(), 14, 0, 200);
    expect(red(blurred, C + 4, C)).toBeGreaterThan(red(plain, C + 4, C) * 2);
    // Round about: as far left as right, up as down.
    expect(red(blurred, C - 4, C)).toBeCloseTo(red(blurred, C + 4, C), 0);
    expect(red(blurred, C, C - 4)).toBeCloseTo(red(blurred, C, C + 4), 0);
  });

  it('average makes every pixel the picture’s mean color', () => {
    const out = averageBlur(dot(2));
    const mean = (25 * 255) / (SIZE * SIZE);
    expect(red(out, 0, 0)).toBeCloseTo(mean, 0);
    expect(red(out, C, C)).toBeCloseTo(mean, 0);
  });

  it('smart blur smooths noise and keeps an edge; its modes draw the edges', () => {
    const data = new Uint8ClampedArray(SIZE * SIZE * 4);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const v = (x < C ? 50 : 200) + ((x + y) % 2 ? 6 : -6);
        data.set([v, v, v, 255], (y * SIZE + x) * 4);
      }
    }
    const planes = toPlanes(data, SIZE, SIZE);
    const out = smartBlur(planes, 3, 10, 'high', 'normal');
    expect(Math.abs(red(out, 8, 8) - 50)).toBeLessThan(3);
    expect(Math.abs(red(out, C - 1, 8) - 50)).toBeLessThan(4);
    expect(Math.abs(red(out, C, 8) - 200)).toBeLessThan(4);
    const edges = smartBlur(planes, 3, 10, 'high', 'edges');
    expect(red(edges, 8, 8)).toBeLessThan(1);
    expect(Math.max(red(edges, C - 1, 8), red(edges, C, 8))).toBeGreaterThan(
      250,
    );
    const overlay = smartBlur(planes, 3, 10, 'low', 'overlay');
    expect(Math.abs(red(overlay, 8, 8) - 50)).toBeLessThan(3);
    expect(
      Math.max(red(overlay, C - 1, 8), red(overlay, C, 8)),
    ).toBeGreaterThan(250);
  });
});
