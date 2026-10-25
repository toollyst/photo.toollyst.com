import { describe, expect, it } from 'vitest';

import {
  defringe,
  guidedUpright,
  type LensSettings,
  lensCorrect,
  measureLines,
  measureLinesOf,
  measureStep,
  NO_LENS,
} from '../../src/filters/lens';
import type { Planes } from '../../src/filters/planes';

const W = 80;
const H = 60;

/** Red is the pixel's x, green its y. */
function ramp(): Planes {
  const data = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) data.set([x, y, 0, 255], (y * W + x) * 4);
  }
  return { width: W, height: H, data };
}

const at = (planes: Planes, x: number, y: number) => {
  const i = (y * planes.width + x) * 4;
  return Array.from(planes.data.slice(i, i + 4));
};

const lens = (over: Partial<LensSettings>) =>
  lensCorrect(ramp(), { ...NO_LENS, ...over });

/** Soft vertical stripes 16 px apart, `source` saying where each pixel comes from. */
function stripes(
  size: number,
  source: (u: number, v: number) => [number, number],
) {
  const data = new Uint8ClampedArray(size * size * 4);
  const radius = Math.hypot(size, size) / 2;
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const [su] = source((x - c) / radius, (y - c) / radius);
      const v = 130 + 100 * Math.sin(((su * radius + c) / 16) * 2 * Math.PI);
      data.set([v, v, v, 255], (y * size + x) * 4);
    }
  }
  return data;
}

describe('lens corrections', () => {
  it('leaves the picture as it is at rest', () => {
    const out = lens({});
    expect(at(out, 13, 41)).toEqual([13, 41, 0, 255]);
  });

  it('distortion pulls a barrel in, and the corners go see-through the other way', () => {
    const [x] = at(lens({ distortion: 100 }), 75, 30);
    expect(x).toBeLessThan(75);
    expect(at(lens({ distortion: -100 }), 0, 0)[3]).toBe(0);
  });

  it('constrain zooms in until no edge is see-through', () => {
    const out = lens({ distortion: -100, constrain: true });
    expect(at(out, 0, 0)[3]).toBe(255);
    expect(at(out, W - 1, H - 1)[3]).toBe(255);
  });

  it('vertical below 0 widens the top and narrows the bottom', () => {
    const out = lens({ vertical: -50 });
    // The top row reads from nearer the middle: it is stretched.
    expect(at(out, 70, 2)[0]).toBeLessThan(70);
    expect(at(out, 60, H / 2 + 10)[0]).toBeGreaterThan(60);
  });

  it('rotate turns the picture clockwise', () => {
    const [, y] = at(lens({ rotate: 10 }), 70, 30);
    // Right of the middle now shows what was above it.
    expect(y).toBeLessThan(29.5);
  });

  it('vignette lightens the corners only', () => {
    const flat: Planes = {
      width: W,
      height: H,
      data: new Float32Array(W * H * 4).fill(100),
    };
    for (let i = 3; i < flat.data.length; i += 4) flat.data[i] = 255;
    const out = lensCorrect(flat, { ...NO_LENS, vignette: 100 });
    expect(at(out, 40, 30)[0]).toBeCloseTo(100, 0);
    expect(at(out, 0, 0)[0]).toBeGreaterThan(150);
  });

  it('fringes scale red and blue against green', () => {
    const out = lens({ fringeRed: 100, fringeBlue: -100 });
    const [r, g] = at(out, 78, 30);
    expect(r).toBeGreaterThan(78);
    expect(g).toBeCloseTo(30, 0);
  });

  it('upright reads how far the picture is turned', () => {
    const turn = (4 * Math.PI) / 180;
    const data = stripes(160, (u, v) => [
      u * Math.cos(-turn) - v * Math.sin(-turn),
      u * Math.sin(-turn) + v * Math.cos(-turn),
    ]);
    const measured = measureLines(data, 160, 160);
    expect(measured.tilt).toBeGreaterThan(3);
    expect(measured.tilt).toBeLessThan(5);
  });

  it('upright reads a keystone and level stands the lines up', () => {
    const k = 0.3;
    const data = stripes(160, (u, v) => [u / (1 + k * v), v / (1 + k * v)]);
    const measured = measureLines(data, 160, 160);
    expect(Math.abs(measured.tilt)).toBeLessThan(1);
    expect(measured.vertical).toBeLessThan(-0.15);
    expect(measured.vertical).toBeGreaterThan(-0.45);
  });

  it('upright reads only the pixels on its grid, so a big picture can send those alone', () => {
    const size = 1100;
    const turn = (3 * Math.PI) / 180;
    const data = stripes(size, (u, v) => [
      u * Math.cos(-turn) - v * Math.sin(-turn) + 0.02 * v * u,
      u * Math.sin(-turn) + v * Math.cos(-turn),
    ]);
    const step = measureStep(size, size);
    expect(step).toBe(3);
    const read = measureLinesOf(
      (x, y) => {
        if (x % step || y % step) throw new Error(`read ${x}, ${y}`);
        const i = (y * size + x) * 4;
        return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      },
      size,
      size,
    );
    expect(read).toEqual(measureLines(data, size, size));
  });
});

describe('defringe', () => {
  it('takes the purple off an edge and leaves purple away from edges', () => {
    const size = 12;
    const data = new Uint8ClampedArray(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const rgb =
          x < 5 ? [20, 20, 20] : x < 7 ? [150, 60, 200] : [240, 240, 240];
        data.set([...rgb, 255], (y * size + x) * 4);
      }
    }
    const flat = new Uint8ClampedArray(size * size * 4);
    for (let p = 0; p < size * size; p++) flat.set([150, 60, 200, 255], p * 4);
    defringe(data, size, size, 100, 0);
    defringe(flat, size, size, 100, 0);
    const i = (5 * size + 5) * 4;
    expect(Math.abs(data[i] - data[i + 2])).toBeLessThan(5);
    expect(flat.slice(i, i + 3)).toEqual(new Uint8ClampedArray([150, 60, 200]));
  });
});

describe('Guided Upright', () => {
  const [W, H] = [300, 200];
  /**
   * Where a result's line from (u1, v1) to (u2, v2) (half-diagonal units)
   * was in a picture turned by `turn` degrees with keystones `kv`, `kh`:
   * a guide drawn along it, 0–1 of the picture.
   */
  const guide = (
    [u1, v1, u2, v2]: number[],
    turn: number,
    kv: number,
    kh: number,
  ): [number, number, number, number] => {
    const radius = Math.hypot(W, H) / 2;
    const t = (-turn * Math.PI) / 180;
    const back = (u: number, v: number) => {
      const rx = u * Math.cos(t) - v * Math.sin(t);
      const ry = u * Math.sin(t) + v * Math.cos(t);
      const w = 1 + kv * ry + kh * rx;
      return [
        ((W - 1) / 2 + (rx / w) * radius) / W,
        ((H - 1) / 2 + (ry / w) * radius) / H,
      ];
    };
    return [...back(u1, v1), ...back(u2, v2)] as [
      number,
      number,
      number,
      number,
    ];
  };

  it('finds the turn and keystone that make two leaning lines stand up', () => {
    const lines = [
      [-0.25, -0.3, -0.25, 0.3],
      [0.3, -0.3, 0.3, 0.3],
    ].map((line) => guide(line, 3, 0.15, 0));
    const measured = guidedUpright(lines, W, H);
    expect(measured?.tilt).toBeCloseTo(-3, 1);
    expect(measured?.vertical).toBeCloseTo(0.15, 2);
    expect(Math.abs(measured?.horizontal ?? 1)).toBeLessThan(0.01);
  });

  it('takes level lines too, for both keystones', () => {
    const lines = [
      [-0.25, -0.3, -0.25, 0.3],
      [0.3, -0.3, 0.3, 0.3],
      [-0.3, -0.2, 0.3, -0.2],
      [-0.3, 0.25, 0.3, 0.25],
    ].map((line) => guide(line, -2, -0.1, 0.12));
    const measured = guidedUpright(lines, W, H);
    expect(measured?.tilt).toBeCloseTo(2, 1);
    expect(measured?.vertical).toBeCloseTo(-0.1, 2);
    expect(measured?.horizontal).toBeCloseTo(0.12, 2);
  });

  it('only turns by one guide, and does nothing with none', () => {
    const [line] = [[0.1, -0.3, 0.1, 0.3]].map((l) => guide(l, 4, 0, 0));
    const measured = guidedUpright([line], W, H);
    expect(measured?.tilt).toBeCloseTo(-4, 1);
    expect(Math.abs(measured?.vertical ?? 1)).toBeLessThan(0.02);
    expect(guidedUpright([], W, H)).toBeNull();
  });
});
