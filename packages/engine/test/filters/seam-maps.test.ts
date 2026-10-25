import { describe, expect, it } from 'vitest';
import {
  carveRows,
  contentAwareScale,
  type FloatRows,
  grayAcross,
  grayDown,
  NOTHING,
  rankRow,
  type SeamCarve,
  seamMaps,
  seamOrder,
} from '../../src/filters/seam-carve';
import { skinOf } from '../../src/layers/content-aware-scale/plan';
import * as before from './seam-carve-before';

/*
 * Content-aware Scale as maps (what the GPU engine moves pixels by) and
 * the faster seam search: the very seams and pixels the carving before
 * them gave (`seam-carve-before.ts`, the code as it was), bit for bit.
 */

/** A made-up number source, the same every run. */
function numbers(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/**
 * A picture of floats 0–1 (some past them) with plain stretches, steps
 * and noise, so seams have choices to make, ties among them.
 */
function floats(width: number, height: number, seed: number): Float32Array {
  const next = numbers(seed);
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const band = Math.floor((x * 5) / width) % 2;
      const noise = next();
      data[p] = band ? 0.8 : noise < 0.2 ? noise * 1.3 : 0.25;
      data[p + 1] = Math.sin(x / 7 + y / 11) * 0.5 + 0.5 + (noise - 0.5) * 0.1;
      data[p + 2] = noise > 0.9 ? 1.2 : ((x + y) % 9) / 9;
      data[p + 3] = noise < 0.05 ? 0.5 : 1;
    }
  }
  return data;
}

/** How many of two float arrays' values differ in their bits. */
function apartBits(a: Float32Array, b: Float32Array) {
  const x = new Uint32Array(a.buffer, a.byteOffset, a.length);
  const y = new Uint32Array(b.buffer, b.byteOffset, b.length);
  let apart = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) apart++;
  return apart;
}

const levels = (data: Float32Array) => Float32Array.from(data, (v) => v * 255);

const rowsOf = (
  data: Float32Array,
  width: number,
  height: number,
): FloatRows => ({
  rows: Array.from({ length: height }, (_, y) =>
    data.subarray(y * width * 4, (y + 1) * width * 4),
  ),
  width,
  height,
});

/** One side's map applied to levels, as the GPU engine applies it. */
function applied(
  data: Float32Array,
  w: number,
  h: number,
  across: SeamCarve | null,
  down: SeamCarve | null,
) {
  const width = across ? across.to : w;
  const height = down ? down.to : h;
  const mid = new Float32Array(width * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < width; x++) {
      const e = across
        ? across.map[rankRow(y, across.rows, h) * width + x]
        : x * 2;
      if (e === NOTHING) continue;
      const p = (y * w + (e >> 1)) * 4;
      const q = (y * w + Math.min(w - 1, (e >> 1) + 1)) * 4;
      for (let c = 0; c < 4; c++)
        mid[(y * width + x) * 4 + c] =
          e & 1 ? (data[p + c] + data[q + c]) / 2 : data[p + c];
    }
  }
  const out = new Float32Array(width * height * 4);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const e = down
        ? down.map[rankRow(x, down.rows, width) * height + y]
        : y * 2;
      if (e === NOTHING) continue;
      const p = ((e >> 1) * width + x) * 4;
      const q = (Math.min(h - 1, (e >> 1) + 1) * width + x) * 4;
      for (let c = 0; c < 4; c++)
        out[(y * width + x) * 4 + c] =
          e & 1 ? (mid[p + c] + mid[q + c]) / 2 : mid[p + c];
    }
  }
  return { data: out, width, height };
}

describe('seam search', () => {
  it('finds the seams it found before, protected or not', () => {
    for (const [w, h, seams, seed] of [
      [37, 23, 12, 1],
      [64, 9, 63, 2],
      [5, 40, 4, 3],
      [120, 80, 50, 4],
    ]) {
      const next = numbers(seed);
      // Coarse grays: many costs tie, so `<` against `<=` would show.
      const gray = Float32Array.from(
        { length: w * h },
        () => Math.floor(next() * 6) / 5,
      );
      const protect = Float32Array.from({ length: w * h }, () =>
        next() < 0.3 ? next() : 0,
      );
      expect(seamOrder(gray, w, h, seams)).toEqual(
        before.seamOrder(gray, w, h, seams),
      );
      expect(seamOrder(gray, w, h, seams, protect)).toEqual(
        before.seamOrder(gray, w, h, seams, protect),
      );
    }
  });
});

describe('carving rows by the map', () => {
  it('gives the pixels it gave before, taken out and doubled', () => {
    for (const [w, h, rw, rh, width, seed] of [
      [61, 17, 31, 9, 40, 5],
      [61, 17, 31, 9, 91, 6],
      [33, 3, 33, 3, 49, 7],
      // Seams short of what is asked: the rest from the middle out.
      [20, 5, 20, 5, 7, 8],
      [20, 5, 20, 5, 30, 9],
      // More doubled than the row has: the rest stays clear.
      [10, 4, 10, 4, 25, 10],
      // A rank taller than the picture.
      [12, 1, 6, 2, 9, 11],
    ]) {
      const next = numbers(seed);
      const rank = Int32Array.from({ length: rw * rh }, () =>
        next() < 0.4 ? Math.floor(next() * 8) : 0x7fffffff,
      );
      const data = levels(floats(w, h, seed));
      const bytes = Uint8ClampedArray.from(data);
      expect(
        carveRows({ data, width: w, height: h }, rank, rw, rh, width),
      ).toEqual(
        before.carveRows({ data, width: w, height: h }, rank, rw, rh, width),
      );
      expect(
        carveRows({ data: bytes, width: w, height: h }, rank, rw, rh, width),
      ).toEqual(
        before.carveRows(
          { data: bytes, width: w, height: h },
          rank,
          rw,
          rh,
          width,
        ),
      );
    }
  });

  it('scales as it scaled before, bytes and floats', () => {
    const data = levels(floats(70, 45, 12));
    const bytes = Uint8ClampedArray.from(data);
    for (const [width, height] of [
      [50, 45],
      [91, 60],
      [70, 31],
    ]) {
      for (const protect of [undefined, skinOf]) {
        expect(
          contentAwareScale(
            { data, width: 70, height: 45 },
            width,
            height,
            protect,
          ),
        ).toEqual(
          before.contentAwareScale(
            { data, width: 70, height: 45 },
            width,
            height,
            protect,
          ),
        );
        expect(
          contentAwareScale(
            { data: bytes, width: 70, height: 45 },
            width,
            height,
            protect,
          ),
        ).toEqual(
          before.contentAwareScale(
            { data: bytes, width: 70, height: 45 },
            width,
            height,
            protect,
          ),
        );
      }
    }
  });
});

describe('seam maps', () => {
  it('carve the picture the very way the carved picture is carved', () => {
    for (const [w, h, width, height, seed] of [
      [53, 37, 40, 37, 13],
      [53, 37, 53, 26, 14],
      [53, 37, 71, 50, 15],
      [53, 37, 30, 55, 16],
      [41, 61, 60, 30, 17],
      // Past the side seams are found at: found on a smaller copy.
      [700, 330, 560, 400, 18],
      [330, 700, 470, 520, 19],
    ]) {
      const source = floats(w, h, seed);
      for (const protect of [undefined, skinOf]) {
        const maps = seamMaps(rowsOf(source, w, h), width, height, protect);
        expect(maps.across === null).toBe(width === w);
        expect(maps.down === null).toBe(height === h);
        const want = before.contentAwareScale(
          { data: levels(source), width: w, height: h },
          width,
          height,
          protect,
        );
        const got = applied(levels(source), w, h, maps.across, maps.down);
        expect(got.width).toBe(want.width);
        expect(got.height).toBe(want.height);
        // Bit for bit (a deep compare of so many floats is slow).
        expect(got.data.length).toBe(want.data.length);
        expect(apartBits(got.data, want.data)).toBe(0);
      }
    }
  });

  it('see the very gray copies the carved, turned picture gives', () => {
    for (const [w, h, width, sw, sh, seed] of [
      [53, 37, 40, 37, 31, 21],
      [53, 37, 71, 19, 50, 22],
      [700, 330, 560, 227, 480, 23],
    ]) {
      const source = floats(w, h, seed);
      const data = levels(source);
      const picture = rowsOf(source, w, h);
      expect(grayAcross(picture, 29, 13)).toEqual(
        before.grayCopy({ data, width: w, height: h }, 29, 13),
      );
      expect(grayDown(picture, null, sw, sh)).toEqual(
        before.grayCopy(
          before.transposed({ data, width: w, height: h }),
          sw,
          sh,
        ),
      );
      const { across } = seamMaps(picture, width, h);
      const carved = applied(data, w, h, across, null);
      expect(grayDown(picture, across, sw, sh)).toEqual(
        before.grayCopy(before.transposed(carved), sw, sh),
      );
    }
  });

  it('read rows that run past the picture, as a GPU readback pads them', () => {
    const w = 45;
    const h = 30;
    const source = floats(w, h, 20);
    const padded: FloatRows = {
      rows: Array.from({ length: h }, (_, y) => {
        const row = new Float32Array(64 * 4).fill(Number.NaN);
        row.set(source.subarray(y * w * 4, (y + 1) * w * 4));
        return row;
      }),
      width: w,
      height: h,
    };
    expect(seamMaps(padded, 60, 21, skinOf)).toEqual(
      seamMaps(rowsOf(source, w, h), 60, 21, skinOf),
    );
  });
});
