import { describe, expect, it } from 'vitest';

import { perspectiveCrop, straightSize } from '../../src/filters/perspective';
import {
  carveRows,
  contentAwareScale,
  KEPT,
  seamOrder,
} from '../../src/filters/seam-carve';
import type { Pixels } from '../../src/stack/panorama';

function picture(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++)
      data.set([...color(x, y), 255], (y * width + x) * 4);
  }
  return { data, width, height };
}

const red = (p: Pixels, x: number, y: number) => p.data[(y * p.width + x) * 4];

describe('perspective crop', () => {
  it('straightens a leaning quad to the rectangle it was', () => {
    // A checker drawn in perspective: the left edge taller than the right.
    const source = picture(200, 200, (x, y) => {
      const u = (x - 20) / 160;
      const top = 20 + 30 * u;
      const bottom = 180 - 30 * u;
      const v = (y - top) / (bottom - top);
      if (u < 0 || u > 1 || v < 0 || v > 1) return [0, 0, 0];
      return (Math.floor(u * 4) + Math.floor(v * 4)) % 2
        ? [255, 255, 255]
        : [80, 80, 80];
    });
    const quad: [number, number][] = [
      [20, 20],
      [180, 50],
      [180, 150],
      [20, 180],
    ];
    const size = straightSize(quad as never);
    expect(size.width).toBeGreaterThan(160);
    const out = perspectiveCrop(source, quad as never, 160, 160) as Pixels;
    // The first column of cells: dark, light, dark, light from the top.
    expect(red(out, 20, 20)).toBeLessThan(120);
    expect(red(out, 20, 60)).toBeGreaterThan(200);
    expect(red(out, 60, 20)).toBeGreaterThan(200);
    expect(red(out, 140, 140)).toBeLessThan(120);
  });
});

describe('content-aware scale', () => {
  // Two red posts on a plain gray ground: the ground gives, the posts don't.
  const posts = () =>
    picture(120, 40, (x, y) =>
      (x >= 20 && x < 30) || (x >= 90 && x < 100)
        ? (x + y) % 2
          ? [250, 30, 30]
          : [190, 30, 30]
        : [120, 120, 120],
    );

  it('takes seams out of the plain ground first', () => {
    const p = posts();
    const gray = Float32Array.from(
      { length: 120 * 40 },
      (_, i) => p.data[i * 4] / 255,
    );
    const rank = seamOrder(gray, 120, 40, 40);
    for (let y = 0; y < 40; y += 13) {
      for (let x = 21; x < 29; x++) expect(rank[y * 120 + x]).toBe(KEPT);
    }
    const taken = rank.filter((r) => r !== KEPT).length;
    expect(taken).toBe(40 * 40);
  });

  it('narrows and widens, the posts kept whole', () => {
    for (const width of [70, 160]) {
      const out = contentAwareScale(posts(), width, 40);
      expect(out.width).toBe(width);
      // Each post is still ten red pixels wide.
      const row = Array.from(
        { length: width },
        (_, x) => red(out, x, 20) > 180,
      );
      expect(row.filter(Boolean).length).toBe(20);
    }
  });

  it('carves rows to the asked width, each row alike', () => {
    const p = posts();
    const rank = new Int32Array(120 * 40).fill(KEPT);
    for (let y = 0; y < 40; y++)
      for (let x = 50; x < 60; x++) rank[y * 120 + x] = x - 50;
    const out = carveRows(p, rank, 120, 40, 115);
    expect(out.width).toBe(115);
    expect(red(out, 25, 0)).toBeGreaterThan(180);
    expect(red(out, 92, 39)).toBeGreaterThan(180);
  });

  it('shortens a picture by turning it', () => {
    const tall = picture(20, 60, (x, y) =>
      y >= 10 && y < 15
        ? (x + y) % 2
          ? [250, 30, 30]
          : [190, 30, 30]
        : [120, 120, 120],
    );
    const out = contentAwareScale(tall, 20, 40);
    expect(out.height).toBe(40);
    const column = Array.from({ length: 40 }, (_, y) => red(out, 10, y) > 180);
    expect(column.filter(Boolean).length).toBe(5);
  });
});
