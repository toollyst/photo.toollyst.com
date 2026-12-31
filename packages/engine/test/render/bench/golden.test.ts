import { describe, expect, it } from 'vitest';

import { layerApart } from '../../../src/render/bench/bench-pictures';
import {
  bytesHash,
  GOLDEN_GRID,
  GOLDEN_RISKY,
  GOLDEN_UNIFORM,
  goldenApart,
  goldenOf,
  uniformPoints,
} from '../../../src/render/bench/golden';

const WIDTH = 192;
const HEIGHT = 128;
/** Where the made-up picture's hard edge is: a column. */
const EDGE = 121;

/** A photo-like picture: a gradient, a hard edge, grain, and a see-through band at the bottom. */
function picture(width = WIDTH, height = HEIGHT) {
  const bytes = new Uint8ClampedArray(width * height * 4);
  let seed = 7;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grain = (seed % 5) - 2;
      const p = (y * width + x) * 4;
      const dark = x >= EDGE;
      bytes[p] = (dark ? 30 : 200) + grain;
      bytes[p + 1] = Math.round((y / height) * 180) + grain;
      bytes[p + 2] = Math.round((x / width) * 220);
      bytes[p + 3] = y >= height - 16 ? 64 + x : 255;
    }
  }
  return bytes;
}

/** The bytes as a GPU result would hold them: straight floats, each channel moved by `levels`. */
const floatsOf = (bytes: ArrayLike<number>, levels = 0) =>
  Float32Array.from(bytes, (v) => (v + levels) / 255);

describe('goldenOf', () => {
  it('keeps a few kilobytes of a picture, as text', () => {
    const golden = goldenOf(picture(), WIDTH, HEIGHT);
    expect(golden).toMatchObject({ width: WIDTH, height: HEIGHT });
    const kept = (text: string) => atob(text).length;
    expect(kept(golden.cells)).toBe(GOLDEN_GRID * GOLDEN_GRID * 4 * 2);
    expect(kept(golden.uniform)).toBe(GOLDEN_UNIFORM * 4);
    expect(kept(golden.risky)).toBe(
      GOLDEN_GRID * GOLDEN_GRID * GOLDEN_RISKY * 8,
    );
    // Whatever the picture's size.
    const large = goldenOf(picture(1536, 1024), 1536, 1024);
    const text = large.cells.length + large.uniform.length + large.risky.length;
    expect(text).toBeLessThan(12_000);
  });

  it('is the same for the same bytes', () => {
    expect(goldenOf(picture(), WIDTH, HEIGHT)).toEqual(
      goldenOf(picture(), WIDTH, HEIGHT),
    );
  });

  it('keeps the pixels along the edge, where results part first', () => {
    const golden = goldenOf(picture(), WIDTH, HEIGHT);
    const risky = Uint8Array.from(atob(golden.risky), (c) => c.charCodeAt(0));
    const view = new DataView(risky.buffer);
    const columns = new Set<number>();
    for (let at = 0; at < risky.length; at += 8) {
      columns.add(view.getUint32(at, true) % WIDTH);
    }
    // Next to the edge (its last bright column, or the first dark one).
    expect([...columns].some((x) => x === EDGE - 1 || x === EDGE)).toBe(true);
  });

  it('takes a picture smaller than its grid', () => {
    const tiny = picture(3, 2);
    const golden = goldenOf(tiny, 3, 2);
    // See-through: a byte times its alpha against what the canvas held.
    expect(
      goldenApart(golden, { data: tiny, width: 3, height: 2 }).max,
    ).toBeLessThanOrEqual(0.5);
  });
});

describe('goldenApart', () => {
  const bytes = picture();
  const golden = goldenOf(bytes, WIDTH, HEIGHT);
  const as = (data: Float32Array | Uint8ClampedArray) => ({
    data,
    width: WIDTH,
    height: HEIGHT,
  });

  it('finds the same picture the same, as bytes or as floats', () => {
    // Where it is see-through, the straight byte times its alpha against
    // the byte the canvas held: half a level at most.
    const same = goldenApart(golden, as(bytes));
    expect(same.max).toBeLessThanOrEqual(0.5);
    expect(same.over).toBe(0);
    const floats = goldenApart(golden, as(floatsOf(bytes)));
    // A straight float times the alpha byte against the byte the canvas held.
    expect(floats.max).toBeLessThanOrEqual(0.5);
    expect(floats.cells).toBeLessThanOrEqual(0.5);
  });

  it('holds a result as layerApart does, at the pixels it kept', () => {
    // Half a level everywhere (and half a level of the canvas's rounding
    // where it is see-through): within a level, as the live comparison.
    const near = floatsOf(bytes, 0.5);
    const apart = goldenApart(golden, as(near));
    expect(apart.max).toBeLessThanOrEqual(1);
    expect(apart.max).toBeLessThanOrEqual(layerApart(bytes, near).max);
    expect(apart.over).toBe(0);
    // Three levels off everywhere: found at the pixels and in the cells.
    const far = goldenApart(golden, as(floatsOf(bytes, 3)));
    expect(far.max).toBeGreaterThan(2);
    expect(far.cells).toBeGreaterThan(2);
    expect(far.over).toBeGreaterThan(0.4);
  });

  it('finds a seam along an edge that a cell’s mean hides', () => {
    // The edge's columns moved 12 levels: 2 of 12 columns in a cell.
    const seam = floatsOf(bytes);
    for (let y = 0; y < HEIGHT; y++) {
      for (const x of [EDGE - 1, EDGE]) {
        seam[(y * WIDTH + x) * 4 + 1] += 12 / 255;
      }
    }
    const apart = goldenApart(golden, as(seam));
    expect(apart.max).toBeGreaterThan(10);
  });

  it('finds a block that moved in one cell', () => {
    // A 12 × 8 cell, its color moved 4 levels in its middle 8 × 6.
    const block = floatsOf(bytes);
    for (let y = 1; y < 7; y++) {
      for (let x = 2; x < 10; x++) block[(y * WIDTH + x) * 4] += 4 / 255;
    }
    expect(goldenApart(golden, as(block)).cells).toBeGreaterThan(1.5);
  });

  it('fails a NaN anywhere, and another size', () => {
    const nan = floatsOf(bytes);
    nan[(5 * WIDTH + 77) * 4 + 2] = Number.NaN;
    expect(goldenApart(golden, as(nan)).max).toBeNaN();
    const other = goldenApart(golden, {
      data: floatsOf(picture(WIDTH, HEIGHT - 1)),
      width: WIDTH,
      height: HEIGHT - 1,
    });
    expect(other.max).toBeNaN();
    expect(other.size).toBe(`${WIDTH}×${HEIGHT - 1}, not ${WIDTH}×${HEIGHT}`);
  });
});

describe('uniformPoints', () => {
  it('spreads its points over the picture, the same each time', () => {
    const points = uniformPoints(WIDTH, HEIGHT);
    expect(points).toHaveLength(GOLDEN_UNIFORM);
    expect(points).toEqual(uniformPoints(WIDTH, HEIGHT));
    expect(Math.min(...points)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...points)).toBeLessThan(WIDTH * HEIGHT);
    // Every quarter of the picture has its share.
    const quarters = [0, 0, 0, 0];
    for (const p of points) {
      const x = p % WIDTH;
      const y = Math.floor(p / WIDTH);
      quarters[(x < WIDTH / 2 ? 0 : 1) + (y < HEIGHT / 2 ? 0 : 2)]++;
    }
    for (const count of quarters) {
      expect(count).toBeGreaterThan(GOLDEN_UNIFORM / 4 - 16);
    }
  });
});

describe('bytesHash', () => {
  it('is FNV-1a', () => {
    expect(bytesHash([])).toBe('811c9dc5');
    expect(bytesHash([0x61])).toBe('e40c292c');
    expect(bytesHash(picture())).not.toBe(
      bytesHash(picture(WIDTH, HEIGHT - 1)),
    );
  });
});
