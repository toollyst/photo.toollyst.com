import { describe, expect, it } from 'vitest';

import {
  blurred,
  dryOf,
  fingerOf,
  goThrough,
  letThrough,
  sharpened,
  smudgeStroke,
  type Wet,
  wetOf,
} from '../../src/retouch/rub';

const [W, H] = [240, 160];

/** A picture by a function of its place, 0–1. */
function picture(
  color: (x: number, y: number) => number[],
  width = W,
  height = H,
): Wet {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = color((x + 0.5) / width, (y + 0.5) / height);
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return wetOf(data, { x: 0, y: 0, width, height });
}
const at = (wet: Wet, x: number, y: number) => [
  ...dryOf(wet, {
    x: Math.floor(x * wet.width),
    y: Math.floor(y * wet.height),
    width: 1,
    height: 1,
  }),
];
/** Red on the left, blue on the right. */
const halves = (x: number) => (x < 0.5 ? [200, 20, 20] : [20, 20, 200]);
const across = { erase: false, size: 20, points: [0.3, 0.5, 0.8, 0.5] };

describe('smudging', () => {
  it('drags what was under the brush along, the stronger the further', () => {
    const red = (strength: number) => {
      const wet = picture(halves);
      smudgeStroke(wet, { ...across, strength }, W, H);
      return [0.53, 0.6, 0.75].map((x) => at(wet, x, 0.5)[0]);
    };
    const [weak, strong] = [red(30), red(90)];
    expect(weak[0]).toBeGreaterThan(weak[1]);
    expect(weak[2]).toBeLessThan(25);
    strong.forEach((v, i) => {
      expect(v).toBeGreaterThan(weak[i]);
    });
    // All of its strength: to where it is let go.
    expect(red(100)[2]).toBeGreaterThan(190);
  });

  it('goes as wide and as strong as the pen is pressed, each where the brush says so', () => {
    // How much red is carried to the blue side, at its middle and near its edge.
    const red = (pressure: number, brush?: object) => {
      const wet = picture(halves);
      const stroke = {
        ...across,
        strength: 90,
        pressure: [pressure, pressure],
        ...(brush ? { brush } : {}),
      };
      smudgeStroke(wet, stroke, W, H);
      return [0.5, 0.585].map((y) => at(wet, 0.55, y)[0]);
    };
    const [middle, edge] = red(1);
    expect(edge).toBeGreaterThan(60);
    for (const narrow of [red(0.4), red(0.4, { pressureSize: true })]) {
      expect(narrow[0]).toBeGreaterThan(60);
      expect(narrow[1]).toBe(20);
    }
    const weak = red(0.4, { pressureOpacity: true });
    expect(weak[0]).toBeLessThan(middle);
    expect(weak[1]).toBeGreaterThan(20);
  });

  it('comes out the same told bit by bit as at once', () => {
    const points = [0.3, 0.5, 0.42, 0.52, 0.55, 0.47, 0.8, 0.5];
    const stroke = { ...across, points, strength: 70, soft: 40 };
    const whole = picture(halves);
    smudgeStroke(whole, stroke, W, H);
    const bits = picture(halves);
    const finger = fingerOf(bits, stroke, H);
    for (let i = 0; i < 4; i++) {
      const now = { ...stroke, points: points.slice(0, 2 * i + 2) };
      goThrough(finger, now, i, { width: W, height: H });
    }
    expect(bits.data).toEqual(whole.data);
  });

  it('leaves what it didn’t touch, and all where there is nothing to see', () => {
    const wet = picture(halves);
    const before = dryOf(wet);
    smudgeStroke(wet, { ...across, points: [0.1, 0.5, 0.3, 0.5] }, W, H);
    expect(dryOf(wet)).toEqual(before);
  });

  it('starts with a color on the finger', () => {
    const wet = picture(() => [250, 250, 250]);
    smudgeStroke(wet, { ...across, strength: 60, color: '#000000' }, W, H);
    expect(at(wet, 0.33, 0.5)[0]).toBeLessThan(140);
    expect(at(wet, 0.78, 0.5)[0]).toBeGreaterThan(235);
  });

  it('brings no dark rim from what is clear', () => {
    const wet = picture((x) => (x < 0.5 ? [200, 40, 40, 255] : [0, 0, 0, 0]));
    smudgeStroke(wet, { ...across, strength: 80, soft: 60 }, W, H);
    for (let x = 0.3; x < 0.8; x += 0.02) {
      const [r, , , a] = at(wet, x, 0.5);
      if (a > 8) expect(r).toBeGreaterThan(190);
    }
    expect(at(wet, 0.55, 0.5)[3]).toBeGreaterThan(60);
  });

  it('is the same on a smaller copy', () => {
    const wave = (x: number, y: number) =>
      [0, 1, 2].map((c) => 128 + 90 * Math.sin(9 * x + 5 * y + c * 2));
    const stroke = {
      ...across,
      soft: 50,
      strength: 70,
      points: [0.2, 0.3, 0.5, 0.7, 0.8, 0.4],
    };
    const large = picture(wave, W * 4, H * 4);
    smudgeStroke(large, stroke, W * 4, H * 4);
    const small = picture(wave);
    smudgeStroke(small, stroke, W, H);
    const off: number[] = [];
    for (let y = 2; y < H; y += 4) {
      for (let x = 2; x < W; x += 4) {
        const [a, b] = [large, small].map((wet) =>
          at(wet, (x + 0.5) / W, (y + 0.5) / H),
        );
        off.push(Math.abs(a[0] - b[0]));
      }
    }
    off.sort((a, b) => a - b);
    expect(off[Math.floor(off.length * 0.95)]).toBeLessThanOrEqual(8);
  });
});

describe('blurring and sharpening', () => {
  const edge = (x: number) => (x < 0.5 ? [60, 60, 60] : [190, 190, 190]);

  it('softens the more the stronger', () => {
    const soft = (strength: number) =>
      at(blurred(picture(edge, 2400, 40), strength, 1600), 0.498, 0.5)[0];
    expect(soft(20)).toBeLessThan(soft(60));
    expect(soft(60)).toBeLessThan(soft(100));
    expect(soft(100)).toBeGreaterThan(95);
  });

  it('never goes past the lightest and the darkest, however often', () => {
    let wet = blurred(picture(edge), 40, H * 4);
    const steep = (on: Wet) => at(on, 0.52, 0.5)[0] - at(on, 0.48, 0.5)[0];
    const before = steep(wet);
    for (let i = 0; i < 10; i++) wet = sharpened(wet, 100, H);
    expect(steep(wet)).toBeGreaterThan(before);
    const data = dryOf(wet);
    for (let i = 0; i < data.length; i += 4) {
      expect(data[i]).toBeGreaterThanOrEqual(59);
      expect(data[i]).toBeLessThanOrEqual(191);
    }
  });

  it('goes only where the brush lets it', () => {
    const wet = picture(edge);
    const before = dryOf(wet);
    const cover = new Uint8Array(W * H).fill(255, 0, (W * H) / 2);
    letThrough(wet, blurred(picture(edge), 100, H * 8), cover);
    const after = dryOf(wet);
    expect(after.subarray(after.length / 2)).toEqual(
      before.subarray(before.length / 2),
    );
    expect(after.subarray(0, after.length / 2)).not.toEqual(
      before.subarray(0, before.length / 2),
    );
  });
});
