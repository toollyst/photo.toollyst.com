import { describe, expect, it } from 'vitest';

import { exactMapped } from '../../src/render/exact';
import {
  CORNER_FLOATS,
  cellRecords,
  deepestLevel,
  hullTriangles,
  meshCorners,
  RECORD_FLOATS,
} from '../../src/render/gpu/paint/mesh';
import { halvesOf } from '../../src/render/gpu/resample';
import {
  cubicWeights,
  drawMesh,
  mipLevels,
  premultiply,
  triangleLod,
} from '../../src/render/resample';

/*
 * The CPU pieces of the GPU's resampling: the triangles it draws, the
 * picture's halves it reads, and the float drawing it is checked against.
 */

/** A grid of 2 × 2 points (one cell) at `corners`: top left, top right, bottom left, bottom right. */
const cell = (...corners: number[]) => corners;

/** The floats of triangle `t`'s corner `k` (0–2). */
const cornerOf = (floats: Float32Array, t: number, k: number) =>
  floats.subarray((t * 3 + k) * CORNER_FLOATS, (t * 3 + k + 1) * CORNER_FLOATS);

/** Where a pixel point reads the picture, by the triangle's own map. */
function readsAt(own: Float32Array, x: number, y: number) {
  const [left, upper] = [own[5], own[6]];
  const [u0, v0, dux, duy, dvx, dvy] = own.subarray(9, 15);
  return [
    u0 + dux * (x - left) + duy * (y - upper),
    v0 + dvx * (x - left) + dvy * (y - upper),
  ];
}

/** A side's distance from a pixel point, positive inside. */
function sideAt(own: Float32Array, side: number, x: number, y: number) {
  const [nx, ny, c] = own.subarray(15 + side * 3, 18 + side * 3);
  return nx * (x - own[5]) + ny * (y - own[6]) + c;
}

describe("the GPU's mesh", () => {
  const points = cell(10, 20, 50, 22, 12, 60, 49, 63);
  const base = { width: 40, height: 40 };
  const size = { width: 80, height: 80 };
  const floats = meshCorners(points, 1, 1, base, size, 5);

  it('draws each cell as two triangles, then again for the softened edge', () => {
    expect(floats.length).toBe(4 * 3 * CORNER_FLOATS);
    // First round in front of the second.
    expect(cornerOf(floats, 0, 0)[2]).toBeLessThan(cornerOf(floats, 2, 0)[2]);
    // How far past its sides each round reaches.
    expect(cornerOf(floats, 0, 0)[4]).toBeLessThan(1e-3);
    expect(cornerOf(floats, 2, 0)[4]).toBe(1);
  });

  it("carries the triangle's map: its corners read the picture's corners", () => {
    const first = cornerOf(floats, 0, 0);
    const [u, v] = readsAt(first, 50, 22);
    expect(u).toBeCloseTo(1, 5);
    expect(v).toBeCloseTo(0, 5);
    const [u2, v2] = readsAt(first, 49, 63);
    expect(u2).toBeCloseTo(1, 5);
    expect(v2).toBeCloseTo(1, 5);
  });

  it('carries its sides: the corner across from each is its height away', () => {
    const first = cornerOf(floats, 0, 0);
    // Triangle (10, 20), (50, 22), (49, 63); side a is the one across from (10, 20).
    expect(sideAt(first, 0, 50, 22)).toBeCloseTo(0, 4);
    expect(sideAt(first, 0, 49, 63)).toBeCloseTo(0, 4);
    expect(sideAt(first, 0, 10, 20)).toBeGreaterThan(30);
    expect(sideAt(first, 1, 50, 22)).toBeGreaterThan(20);
    expect(sideAt(first, 2, 49, 63)).toBeGreaterThan(30);
  });

  it('draws a softened edge triangle past each side by a pixel and a little', () => {
    const fringe = [0, 1, 2].map((k) => cornerOf(floats, 2, k));
    for (const corner of fringe) {
      const distances = [0, 1, 2].map((s) =>
        sideAt(fringe[0], s, corner[0], corner[1]),
      );
      // Each drawn corner is on two pushed-out sides.
      expect(
        distances.filter((d) => Math.abs(d + 1 + 1 / 16) < 1e-3),
      ).toHaveLength(2);
    }
  });

  it('reads each triangle at the level drawMesh reads it', () => {
    // Shrunk four times each way: two levels down.
    const small = meshCorners(
      cell(0, 0, 10, 0, 0, 10, 10, 10),
      1,
      1,
      base,
      size,
      5,
    );
    expect(cornerOf(small, 0, 0)[3]).toBeCloseTo(2, 5);
    expect(triangleLod(100, 1, base, 5)).toBeCloseTo(2, 5);
    // Enlarged: the picture itself.
    expect(triangleLod(10000, 1, base, 5)).toBe(0);
  });

  it('reads a triangle only turned at the picture itself, its areas rounded or not', () => {
    // The picture's own triangle turned whole degrees: its area is the
    // picture's, give or take the last bit of a double.
    for (let degrees = 1; degrees < 360; degrees++) {
      const t = (degrees * Math.PI) / 180;
      const [bx, by] = [40 * Math.cos(t), 40 * Math.sin(t)];
      const [cx, cy] = [-40 * Math.sin(t), 40 * Math.cos(t)];
      expect(triangleLod(bx * cy - by * cx, 1, base, 5), `${degrees}°`).toBe(0);
    }
  });

  it('leaves out a triangle with no area', () => {
    expect(
      meshCorners(cell(0, 0, 10, 0, 20, 0, 30, 0), 1, 1, base, size, 5),
    ).toHaveLength(0);
  });
});

describe('one cell drawn without a depth test', () => {
  const base = { width: 40, height: 30 };
  const size = { width: 90, height: 70 };

  /** Whether the shader takes pixel (x, y) in a triangle (its own floats). */
  function takes(own: Float32Array, x: number, y: number) {
    const [left, upper, right, lower] = own.subarray(2, 6);
    if (x < left || y < upper || x > right || y > lower) return false;
    const reach = -own[1];
    for (let side = 0; side < 3; side++) {
      const [nx, ny, c] = own.subarray(12 + side * 3, 15 + side * 3);
      if (nx * (x + 0.5 - left) + ny * (y + 0.5 - upper) + c < reach) {
        return false;
      }
    }
    return true;
  }

  /** Whether a point is inside the fan of triangles (x, y each), edges counted. */
  function inFan(fan: number[], x: number, y: number) {
    for (let k = 0; k < fan.length; k += 6) {
      const [ax, ay, bx, by, cx, cy] = fan.slice(k, k + 6);
      const d1 = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      const d2 = (cx - bx) * (y - by) - (cy - by) * (x - bx);
      const d3 = (ax - cx) * (y - cy) - (ay - cy) * (x - cx);
      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) {
        return true;
      }
    }
    return false;
  }

  const cells = [
    // Turned, enlarged, flipped, slanted, shrunk, past the edges.
    cell(30, 5, 80, 20, 15, 45, 65, 60),
    cell(10.3, 4.7, 70.1, 4.7, 10.3, 50.2, 70.1, 50.2),
    cell(70, 10, 20, 10, 70, 60, 20, 60),
    cell(5, 5, 40, 15, 25, 40, 60, 50),
    cell(40, 30, 52, 31, 39, 39, 51, 40),
    cell(-20, -10, 50, -5, -25, 40, 45, 45),
  ];

  it("keeps each triangle's own floats, in drawing order", () => {
    for (const points of cells) {
      const corners = meshCorners(points, 1, 1, base, size, 5);
      const records = cellRecords(corners);
      const triangles = corners.length / (3 * CORNER_FLOATS);
      expect(records.length / RECORD_FLOATS).toBe(triangles);
      for (let t = 0; t < triangles; t++) {
        const own = records.subarray(t * RECORD_FLOATS, t * RECORD_FLOATS + 21);
        for (let k = 0; k < 3; k++) {
          expect(Array.from(own)).toEqual(
            Array.from(cornerOf(corners, t, k).subarray(3)),
          );
        }
      }
    }
  });

  it('covers every pixel a triangle takes with its hull', () => {
    for (const points of cells) {
      const corners = meshCorners(points, 1, 1, base, size, 5);
      const records = cellRecords(corners);
      const fan = hullTriangles(corners);
      let taken = 0;
      for (let y = 0; y < size.height; y++) {
        for (let x = 0; x < size.width; x++) {
          const any = Array.from(
            { length: records.length / RECORD_FLOATS },
            (_, t) =>
              records.subarray(t * RECORD_FLOATS, (t + 1) * RECORD_FLOATS),
          ).some((own) => takes(own, x, y));
          if (!any) continue;
          taken++;
          // Well inside: the GPU's snapping never leaves it out.
          for (const [dx, dy] of [
            [0, 0],
            [1 / 64, 0],
            [-1 / 64, 0],
            [0, 1 / 64],
            [0, -1 / 64],
          ]) {
            expect(inFan(fan, x + 0.5 + dx, y + 0.5 + dy), `${x}, ${y}`).toBe(
              true,
            );
          }
        }
      }
      expect(taken).toBeGreaterThan(0);
    }
  });

  it('reads the halves only as deep as a triangle shrinks', () => {
    // Enlarged or turned: the picture itself.
    expect(deepestLevel(meshCorners(cells[0], 1, 1, base, size, 5))).toBe(0);
    expect(deepestLevel(meshCorners(cells[1], 1, 1, base, size, 5))).toBe(0);
    // A 40 × 30 picture in about 12 × 9: between the first and second half.
    expect(deepestLevel(meshCorners(cells[4], 1, 1, base, size, 5))).toBe(2);
  });
});

describe("the picture's halves", () => {
  it('rounds sides up, as mipLevels does', () => {
    const levels = mipLevels({
      data: new Uint8ClampedArray(13 * 5 * 4),
      width: 13,
      height: 5,
    });
    const halves = halvesOf(13, 5);
    expect(halves.map(({ width, height }) => [width, height])).toEqual(
      levels.map(({ width, height }) => [width, height]),
    );
    // One after another in one buffer.
    expect(halves[1].offset).toBe(13 * 5);
    expect(halves[2].offset).toBe(13 * 5 + 7 * 3);
  });

  it('averages floats without rounding', () => {
    const data = Float32Array.from([1, 2, 3, 4], (v) => v / 255);
    const rgba = new Float32Array(16);
    for (let i = 0; i < 4; i++) rgba.fill(data[i], i * 4, i * 4 + 4);
    const [, half] = mipLevels({ data: rgba, width: 2, height: 2 });
    expect(half.data[0] * 255).toBeCloseTo(2.5, 5);
  });
});

describe('drawing in floats', () => {
  /** An opaque picture whose levels come from `color(x, y)`, in floats. */
  function floats(
    width: number,
    height: number,
    color: (x: number, y: number) => number,
  ) {
    const data = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p++) {
      const v = color(p % width, Math.floor(p / width)) / 255;
      data.set([v, v, v, 1], p * 4);
    }
    return data;
  }

  it('Catmull-Rom weights add up to one and keep a pixel as it is', () => {
    for (const t of [0, 0.25, 0.5, 0.9]) {
      const sum = cubicWeights(t).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 10);
    }
    expect(cubicWeights(0)).toEqual([0, 1, 0, 0]);
  });

  it('draws a picture moved by whole pixels as it is, bicubic or not', () => {
    const source = floats(8, 8, (x, y) => (x * 31 + y * 17) % 256);
    for (const cubic of [false, true]) {
      const out = exactMapped(
        source,
        8,
        8,
        cell(2, 1, 10, 1, 2, 9, 10, 9),
        1,
        { width: 12, height: 10 },
        cubic,
      );
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          const i = ((y + 1) * 12 + x + 2) * 4;
          expect(out[i] * 255).toBeCloseTo((x * 31 + y * 17) % 256, 3);
          expect(out[i + 3]).toBeCloseTo(1, 6);
        }
      }
    }
  });

  it('is what the 8-bit drawing rounds', () => {
    // Enlarged, so only the picture itself is read.
    const source = floats(16, 16, (x, y) => (x * 7 + y * 3) % 256);
    const bytes = new Uint8ClampedArray(source.length);
    for (let i = 0; i < source.length; i++)
      bytes[i] = Math.round(source[i] * 255);
    const points = cell(3.3, 2.1, 27.5, 5.2, 1.4, 30.8, 29.9, 28.4);
    const size = { width: 32, height: 32 };
    const exact = exactMapped(source, 16, 16, points, 1, size, false);
    const dest = {
      data: new Uint8ClampedArray(32 * 32 * 4),
      width: 32,
      height: 32,
    };
    drawMesh(
      mipLevels(premultiply({ data: bytes, width: 16, height: 16 })),
      dest,
      points,
      1,
      1,
    );
    for (let i = 0; i < dest.data.length; i += 4) {
      // Opaque inside: one rounding.
      if (dest.data[i + 3] < 255) continue;
      expect(Math.abs(dest.data[i] - exact[i] * 255)).toBeLessThanOrEqual(
        0.5 + 1e-6,
      );
    }
  });
});
