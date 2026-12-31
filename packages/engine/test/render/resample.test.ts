import { describe, expect, it } from 'vitest';

import { pictureMap, squareToQuad } from '../../src/core/place/placement';
import type { Stroke } from '../../src/core/types';
import {
  drawMesh,
  mipLevels,
  type Pixels,
  premultiply,
} from '../../src/render/resample';
import { displacePixels, liquifyField } from '../../src/render/strokes/liquify';

/** An opaque picture whose pixels come from `color(x, y)`. */
function picture(
  width: number,
  height: number,
  color: (x: number, y: number) => [number, number, number],
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      data.set([...color(x, y), 255], i);
    }
  }
  return { data, width, height };
}

/** A mesh of `cells` × `cells` through `map`, into a clear picture `size` big. */
function drawThrough(
  source: Pixels,
  size: number,
  map: (s: number, t: number) => [number, number],
  cells = 16,
): Pixels {
  const points: number[] = [];
  for (let j = 0; j <= cells; j++) {
    for (let i = 0; i <= cells; i++) points.push(...map(i / cells, j / cells));
  }
  const dest = {
    data: new Uint8ClampedArray(size * size * 4),
    width: size,
    height: size,
  };
  drawMesh(mipLevels(premultiply(source)), dest, points, cells, cells);
  return dest;
}

const at = (pixels: Pixels, x: number, y: number) =>
  Array.from(
    pixels.data.subarray(
      (y * pixels.width + x) * 4,
      (y * pixels.width + x) * 4 + 4,
    ),
  );

describe('drawing through a mesh', () => {
  it('draws a picture as it is through a flat mesh', () => {
    const source = picture(16, 16, (x, y) => [x * 16, y * 16, 128]);
    const copy = source.data.slice();
    const out = drawThrough(source, 16, (s, t) => [s * 16, t * 16], 4);
    for (let i = 0; i < copy.length; i++) {
      expect(Math.abs(out.data[i] - copy[i])).toBeLessThanOrEqual(1);
    }
  });

  it('puts each part of the picture through a perspective', () => {
    // Left half red, right half blue, into a trapezoid narrower at the top.
    const source = picture(64, 64, (x) => (x < 32 ? [255, 0, 0] : [0, 0, 255]));
    const quad = squareToQuad([40, 10, 60, 10, 90, 90, 10, 90]);
    expect(quad).not.toBeNull();
    const out = drawThrough(source, 100, (s, t) => {
      const w = quad?.[6] ?? 0;
      const h = quad?.[7] ?? 0;
      const q = quad ?? [];
      const k = 1 / (w * s + h * t + 1);
      return [
        (q[0] * s + q[1] * t + q[2]) * k,
        (q[3] * s + q[4] * t + q[5]) * k,
      ];
    });
    expect(at(out, 30, 80)).toEqual([255, 0, 0, 255]);
    expect(at(out, 70, 80)).toEqual([0, 0, 255, 255]);
    // Outside the trapezoid nothing lands; on its edge, part of a pixel.
    expect(at(out, 5, 50)[3]).toBe(0);
    expect(at(out, 50, 5)[3]).toBe(0);
    const edge = at(out, 50, 9)[3];
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(255);
  });

  it('reads a small, far part of a picture smoothly, not one pixel of it', () => {
    // One-pixel checks, shrunk eight times: an even grey, no black or white.
    const checks = picture(64, 64, (x, y) =>
      (x + y) % 2 ? [255, 255, 255] : [0, 0, 0],
    );
    const out = drawThrough(checks, 8, (s, t) => [s * 8, t * 8], 4);
    for (let y = 1; y < 7; y++) {
      for (let x = 1; x < 7; x++) {
        expect(Math.abs(at(out, x, y)[0] - 128)).toBeLessThan(8);
      }
    }
  });

  it('bends with the warp the box holds', () => {
    const map = pictureMap(
      {
        x: 0,
        y: 0,
        width: 1,
        height: 1,
        rotation: 0,
        warp: { columns: 2, rows: 2, points: [0, 0, 1, 0, 0, 1, 0.5, 0.5] },
      },
      { width: 40, height: 40 },
    );
    const source = picture(40, 40, () => [0, 200, 0]);
    const out = drawThrough(source, 40, map, 24);
    // The bottom right corner was pulled in to the middle.
    expect(at(out, 37, 37)[3]).toBe(0);
    expect(at(out, 5, 5)).toEqual([0, 200, 0, 255]);
  });
});

/** Where the dark pixels of a picture are, on average, across. */
function darkMiddle(pixels: Pixels) {
  let sum = 0;
  let count = 0;
  for (let y = 0; y < pixels.height; y++) {
    for (let x = 0; x < pixels.width; x++) {
      if (at(pixels, x, y)[0] < 100) {
        sum += x;
        count += 1;
      }
    }
  }
  return count ? sum / count : -1;
}

describe('liquify', () => {
  const dot = () =>
    picture(100, 100, (x, y) =>
      Math.hypot(x - 30, y - 50) < 5 ? [0, 0, 0] : [255, 255, 255],
    );
  const push: Stroke = {
    erase: false,
    mode: 'push',
    size: 40,
    strength: 100,
    points: [0.3, 0.5, 0.45, 0.5, 0.6, 0.5],
  };

  it('pushes the picture along a stroke', () => {
    const source = dot();
    const field = liquifyField([push], 100, 100);
    expect(field).not.toBeNull();
    if (!field) return;
    const out = new Uint8ClampedArray(source.data.length);
    displacePixels(source, field, out);
    const moved = darkMiddle({ data: out, width: 100, height: 100 });
    expect(moved).toBeGreaterThan(50);
    expect(darkMiddle(source)).toBeCloseTo(30, 0);
  });

  it('bends the same at any size: strokes are in parts of the image', () => {
    const small = liquifyField([push], 100, 100);
    const large = liquifyField([push], 400, 400);
    expect(small?.width).toBe(large?.width);
    // One by one in a loop: expect over a million numbers is slow.
    const a = small?.dx ?? new Float32Array();
    const b = large?.dx ?? new Float32Array(1);
    let same = a.length === b.length;
    for (let i = 0; same && i < a.length; i++) same = a[i] === b[i];
    expect(same).toBe(true);
  });

  it('swells and pinches about the brush, and restores', () => {
    const bloat: Stroke = {
      erase: false,
      mode: 'bloat',
      size: 50,
      strength: 100,
      points: [0.5, 0.5],
    };
    const field = liquifyField([bloat], 100, 100);
    if (!field) throw new Error('No field');
    const right = Math.round(field.width * 0.6) * 1;
    const middle = Math.round(field.height * 0.5);
    // Right of the middle reads from nearer the middle: back toward it.
    expect(field.dx[middle * field.width + right]).toBeLessThan(0);
    const pucker = liquifyField([{ ...bloat, mode: 'pucker' }], 100, 100);
    expect(pucker?.dx[middle * field.width + right]).toBeGreaterThan(0);
    const restored = liquifyField(
      [
        push,
        ...Array.from({ length: 30 }, () => ({
          ...bloat,
          mode: 'restore' as const,
          size: 100,
        })),
      ],
      100,
      100,
    );
    let most = 0;
    for (const n of restored?.dx ?? []) most = Math.max(most, Math.abs(n));
    expect(most).toBeLessThan(0.5);
    expect(
      liquifyField([{ ...push, points: [0.5, 0.5] }], 100, 100),
    ).toBeNull();
    // A field over the whole picture: room beside the other suites.
  }, 30_000);
});
