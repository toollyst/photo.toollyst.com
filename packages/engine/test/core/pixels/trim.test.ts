import { describe, expect, test } from 'vitest';

import {
  FLOAT_TRIM,
  floatTrimBelow,
  type TrimBox,
  trimBox,
  trimBoxOfFloats,
  trimmedTo,
} from '../../../src/core/pixels/trim';

const ALL = { top: true, bottom: true, left: true, right: true };

/** A `width` × `height` picture of `fill`, with `dot` at the given pixels. */
function picture(
  width: number,
  height: number,
  fill: number[],
  dots: [number, number][],
  dot = [255, 0, 0, 255],
) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let p = 0; p < width * height; p++) data.set(fill, p * 4);
  for (const [x, y] of dots) data.set(dot, (y * width + x) * 4);
  return data;
}

describe('trimBox', () => {
  test('cuts the clear edges around what is drawn', () => {
    const data = picture(
      10,
      8,
      [0, 0, 0, 0],
      [
        [2, 1],
        [6, 5],
      ],
    );
    expect(trimBox(data, 10, 8, 'clear', ALL)).toEqual({
      x: 2,
      y: 1,
      width: 5,
      height: 5,
    });
  });

  test('only the sides asked', () => {
    const data = picture(10, 8, [0, 0, 0, 0], [[4, 3]]);
    expect(
      trimBox(data, 10, 8, 'clear', { ...ALL, left: false, bottom: false }),
    ).toEqual({ x: 0, y: 3, width: 5, height: 5 });
  });

  test('by a corner’s color', () => {
    const white = [255, 255, 255, 255];
    const data = picture(6, 6, white, [[2, 2]]);
    expect(trimBox(data, 6, 6, 'top-left', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
    // Red all round but a white dot: trimmed by the bottom right's red.
    const red = picture(6, 6, [255, 0, 0, 255], [[1, 3]], white);
    expect(trimBox(red, 6, 6, 'bottom-right', ALL)).toEqual({
      x: 1,
      y: 3,
      width: 1,
      height: 1,
    });
  });

  test('null when all of it is that color, or nothing is cut', () => {
    expect(trimBox(picture(4, 4, [0, 0, 0, 0], []), 4, 4, 'clear', ALL)).toBe(
      null,
    );
    const full = picture(3, 3, [9, 9, 9, 255], []);
    expect(trimBox(full, 3, 3, 'clear', ALL)).toBeNull();
  });
});

/*
 * RT-106: the GPU engine trims its own floats. A resample leaves noise a
 * level of 255 could never hold (an ulp off the corner's color, alpha
 * tails of 1e-6 around what is drawn): within half a level it is the
 * same, as the 8-bit engine would round it; past that it counts.
 */
describe('trimBoxOfFloats', () => {
  /** Floats 0–1: `fill`, with `dot` at the given pixels. */
  function floats(
    width: number,
    height: number,
    fill: number[],
    dots: [number, number][],
    dot = [1, 0, 0, 1],
  ) {
    const data = new Float32Array(width * height * 4);
    for (let p = 0; p < width * height; p++) data.set(fill, p * 4);
    for (const [x, y] of dots) data.set(dot, (y * width + x) * 4);
    return data;
  }

  test('holds within half a level of 255', () => {
    expect(FLOAT_TRIM).toBeLessThanOrEqual(0.5 / 255);
    expect(FLOAT_TRIM).toBeGreaterThan(0);
  });

  test('alpha tails a resample leaves are clear', () => {
    const data = floats(10, 8, [0.3, 0.2, 0.1, 1e-6], [[4, 3]]);
    // A tail just under half a level, the far corner's.
    data.set([0.9, 0.9, 0.9, 0.49 / 255], (7 * 10 + 9) * 4);
    expect(trimBoxOfFloats(data, 10, 8, 'clear', ALL)).toEqual({
      x: 4,
      y: 3,
      width: 1,
      height: 1,
    });
  });

  test('an ulp off the corner’s color is that color', () => {
    const white = [1, 1, 1, 1];
    const data = floats(6, 6, white, [[2, 2]], [0, 0, 0, 1]);
    data.set([1 - 1e-7, 1, 1 + 1e-7, 1], (5 * 6 + 5) * 4);
    data.set([1, 1 - 0.4 / 255, 1, 1], (0 * 6 + 5) * 4);
    for (const by of ['top-left', 'bottom-right'] as const) {
      expect(trimBoxOfFloats(data, 6, 6, by, ALL)).toEqual({
        x: 2,
        y: 2,
        width: 1,
        height: 1,
      });
    }
  });

  test('more than half a level off still counts', () => {
    const data = floats(6, 6, [0, 0, 0, 0], [[2, 2]]);
    data.set([0, 0, 0, 0.6 / 255], (5 * 6 + 5) * 4);
    expect(trimBoxOfFloats(data, 6, 6, 'clear', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 4,
      height: 4,
    });
    const white = floats(
      6,
      6,
      [1, 1, 1, 1],
      [[2, 2]],
      [1, 1, 1 - 0.6 / 255, 1],
    );
    expect(trimBoxOfFloats(white, 6, 6, 'top-left', ALL)).toEqual({
      x: 2,
      y: 2,
      width: 1,
      height: 1,
    });
  });

  test('a float32 alpha is clear exactly when it is at most floatTrimBelow', () => {
    const below = floatTrimBelow();
    expect(Math.fround(below)).toBe(below);
    expect(below).toBeLessThanOrEqual(FLOAT_TRIM);
    const next = new Float32Array([below]);
    new Uint32Array(next.buffer)[0] += 1;
    expect(next[0]).toBeGreaterThan(FLOAT_TRIM);
  });

  test('the GPU decides in float32 as the CPU does, or says it is unsure', () => {
    // The GPU's test (layers/trim/gpu.ts), in float32: what surely is
    // kept, and what might be (off by exactly the tolerance, rounded).
    function gpuBoxes(
      data: Float32Array,
      width: number,
      height: number,
      corner: number,
    ) {
      const tolerance = Math.fround(FLOAT_TRIM);
      const clear = floatTrimBelow();
      const shown = (p: number) =>
        data[p + 3] <= clear
          ? [0, 0, 0, 0]
          : Array.from(data.subarray(p, p + 4));
      const c = shown(corner);
      const boxes: (TrimBox | null)[] = [null, null];
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const v = shown((y * width + x) * 4);
          const off = v.map((value, i) => Math.abs(Math.fround(value - c[i])));
          const which = off.some((d) => d > tolerance)
            ? 0
            : off.some((d) => d === tolerance)
              ? 1
              : -1;
          if (which < 0) continue;
          const box = boxes[which];
          if (!box) {
            boxes[which] = { x, y, width: 1, height: 1 };
            continue;
          }
          const right = Math.max(box.x + box.width, x + 1);
          const bottom = Math.max(box.y + box.height, y + 1);
          box.x = Math.min(box.x, x);
          box.y = Math.min(box.y, y);
          box.width = right - box.x;
          box.height = bottom - box.y;
        }
      }
      return boxes;
    }
    let seed = 7;
    const random = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    const tolerance = Math.fround(FLOAT_TRIM);
    let decided = 0;
    for (let trial = 0; trial < 200; trial++) {
      const [width, height] = [5 + (trial % 7), 4 + (trial % 5)];
      const data = new Float32Array(width * height * 4);
      const base = [random(), random(), random(), random() < 0.2 ? 0 : 1];
      for (let p = 0; p < width * height; p++) {
        for (let c = 0; c < 4; c++) {
          // Mostly the corner's color, some off by about the tolerance.
          const r = random();
          const off =
            r < 0.6
              ? 0
              : r < 0.8
                ? (random() - 0.5) * 4 * tolerance
                : random() - 0.5;
          data[p * 4 + c] = base[c] + (r < 0.7 ? 0 : off);
        }
        if (random() < 0.1) data[p * 4 + 3] = random() * 2 * FLOAT_TRIM;
      }
      for (const by of ['top-left', 'bottom-right'] as const) {
        const corner = by === 'top-left' ? 0 : (width * height - 1) * 4;
        const [sure, maybe] = gpuBoxes(data, width, height, corner);
        const exact = trimBoxOfFloats(
          Float32Array.from(data),
          width,
          height,
          by,
          ALL,
        );
        const unsure =
          maybe &&
          !(
            sure &&
            maybe.x >= sure.x &&
            maybe.y >= sure.y &&
            maybe.x + maybe.width <= sure.x + sure.width &&
            maybe.y + maybe.height <= sure.y + sure.height
          );
        if (unsure) continue;
        decided++;
        expect(trimmedTo(sure, width, height, ALL), `${trial} ${by}`).toEqual(
          exact,
        );
      }
      // Clear: alpha over floatTrimBelow, decided exactly.
      let drawn: TrimBox | null = null;
      for (let p = 0; p < width * height; p++) {
        if (!(data[p * 4 + 3] > floatTrimBelow())) continue;
        const [x, y] = [p % width, Math.floor(p / width)];
        const box: TrimBox = drawn ?? { x, y, width: 1, height: 1 };
        const right = Math.max(box.x + box.width, x + 1);
        const bottom = Math.max(box.y + box.height, y + 1);
        box.x = Math.min(box.x, x);
        box.y = Math.min(box.y, y);
        box.width = right - box.x;
        box.height = bottom - box.y;
        drawn = box;
      }
      expect(trimmedTo(drawn, width, height, ALL)).toEqual(
        trimBoxOfFloats(Float32Array.from(data), width, height, 'clear', ALL),
      );
    }
    expect(decided).toBeGreaterThan(300);
  });

  test('clear is clear whatever color it hides', () => {
    const data = floats(6, 6, [0, 0, 0, 0], [[3, 1]]);
    data.set([0.7, 0.1, 0.2, 0], 0);
    data.set([0.2, 0.9, 0.2, 1e-7], (5 * 6 + 5) * 4);
    expect(trimBoxOfFloats(data, 6, 6, 'top-left', ALL)).toEqual({
      x: 3,
      y: 1,
      width: 1,
      height: 1,
    });
  });
});
