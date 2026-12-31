import { describe, expect, test } from 'vitest';
import type { Stroke } from '../../src/core/types';
import { seededRandom } from '../../src/render/random';
import { displacePixels, liquifyField } from '../../src/render/strokes/liquify';
import { finish } from '../../src/selection/edging/plane';
import { fieldBounds, type LiquifyField } from '../../src/warp/field';
import { type ReadBy, readFrom, readSteps } from '../../src/warp/read';

const [W, H] = [480, 320];

/** Noise, `clear` of it seen through. */
function noise(clear = false) {
  const random = seededRandom(7);
  const data = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) =>
    i % 4 === 3 ? (clear ? random() * 256 : 255) : random() * 256,
  );
  return { width: W, height: H, data };
}

const strokes: Stroke[] = [
  {
    erase: false,
    size: 40,
    points: [0.1, 0.2, 0.4, 0.5, 0.95, 0.4],
    mode: 'push',
    strength: 70,
  },
  { erase: false, size: 30, points: [0.7, 0.7], mode: 'pucker', strength: 90 },
  { erase: false, size: 30, points: [0.3, 0.8, 0.35, 0.8], mode: 'twirl' },
];

/** All of a picture read through a field, in `bands` with only what each needs. */
function readAll(
  picture: ReturnType<typeof noise>,
  field: LiquifyField,
  by: ReadBy = {},
  bands = 1,
) {
  const { width, height } = picture;
  const out = picture.data.slice();
  const { left, right, top, bottom } = fieldBounds(field, width, height);
  for (let k = 0; k < bands; k++) {
    const at = (n: number) =>
      top + Math.round(((bottom + 1 - top) * n) / bands);
    const box = { left, right: right + 1, top: at(k), bottom: at(k + 1) };
    const from = readFrom(field, width, height, box);
    const wide = from.right - from.left;
    const data = new Uint8ClampedArray(wide * (from.bottom - from.top) * 4);
    for (let y = from.top; y < from.bottom; y++) {
      const row = (y * width + from.left) * 4;
      data.set(
        picture.data.subarray(row, row + wide * 4),
        (y - from.top) * wide * 4,
      );
    }
    const count = box.right - box.left;
    const pixels = new Uint8ClampedArray(count * (box.bottom - box.top) * 4);
    const part = {
      data,
      left: from.left,
      top: from.top,
      wide,
      high: from.bottom - from.top,
    };
    finish(readSteps(part, field, { width, height }, box, pixels, by));
    for (let y = box.top; y < box.bottom; y++) {
      const row = (y - box.top) * count * 4;
      out.set(pixels.subarray(row, row + count * 4), (y * width + left) * 4);
    }
  }
  return out;
}

const firstOff = (a: ArrayLike<number>, b: ArrayLike<number>) =>
  Array.prototype.findIndex.call(a, (v: number, i: number) => v !== b[i]);

describe('a picture read through a field', () => {
  test.each([false, true])(
    'as older layers were, to the byte (seen through: %s)',
    (clear) => {
      const picture = noise(clear);
      const field = liquifyField(strokes, W, H);
      if (!field) throw new Error('nothing moved');
      const was = new Uint8ClampedArray(picture.data.length);
      displacePixels(picture, field, was);
      expect(firstOff(readAll(picture, field), was)).toBe(-1);
    },
  );

  test('in bands, each with only what it reads, as in one', () => {
    const picture = noise();
    const field = liquifyField(strokes, W, H, { sharp: true });
    if (!field) throw new Error('nothing moved');
    const by = { sharp: true };
    const whole = readAll(picture, field, by);
    expect(firstOff(readAll(picture, field, by, 5), whole)).toBe(-1);
  });

  /** A field that moves everything by so many pixels. */
  const moved = (x: number, y: number): LiquifyField => ({
    width: 1024,
    height: Math.round((1024 * H) / W),
    dx: new Float32Array(1024 * 683).fill((x * 1024) / W),
    dy: new Float32Array(1024 * 683).fill((y * Math.round((1024 * H) / W)) / H),
    touched: [0, 0, 1023, 682],
  });

  test('what moves by whole pixels is those pixels; half a pixel on it keeps its texture', () => {
    const picture = noise();
    const whole = readAll(picture, moved(3, -2), { sharp: true });
    for (const [x, y] of [
      [50, 60],
      [200, 200],
      [401, 33],
    ]) {
      const at = (y * W + x) * 4;
      const from = ((y - 2) * W + x + 3) * 4;
      expect([...whole.slice(at, at + 4)]).toEqual([
        ...picture.data.slice(from, from + 4),
      ]);
    }
    const rough = (data: Uint8ClampedArray) => {
      let sum = 0;
      for (let y = 20; y < H - 20; y++)
        for (let x = 20; x < W - 20; x++) {
          const at = (y * W + x) * 4;
          sum += Math.abs(data[at] - data[at + 4]);
        }
      return sum;
    };
    const soft = rough(readAll(picture, moved(0.5, 0)));
    const crisp = rough(readAll(picture, moved(0.5, 0), { sharp: true }));
    expect(crisp / soft).toBeGreaterThan(1.15);
  });

  test('an even gradient stays even', () => {
    const picture = noise();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        picture.data.fill(20 + x * 0.4, (y * W + x) * 4, (y * W + x) * 4 + 3);
    const out = readAll(picture, moved(0.5, 0.3), { sharp: true });
    for (let x = 10; x < W - 10; x++) {
      expect(Math.abs(out[(100 * W + x) * 4] - (20.2 + x * 0.4))).toBeLessThan(
        1.01,
      );
    }
  });

  test('drawn together, a fine pattern goes gray instead of jagging', () => {
    const picture = noise();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = (x + y) % 2 ? 255 : 0;
        picture.data.fill(v, (y * W + x) * 4, (y * W + x) * 4 + 3);
      }
    const [fw, fh] = [1024, Math.round((1024 * H) / W)];
    // Three pixels of it to one, about the middle.
    const field = moved(0, 0);
    for (let y = 0; y < fh; y++)
      for (let x = 0; x < fw; x++) {
        field.dx[y * fw + x] = (x - fw / 2) * 2;
        field.dy[y * fw + x] = (y - fh / 2) * 2;
      }
    const out = readAll(picture, field, { sharp: true });
    for (let x = W / 2 - 40; x < W / 2 + 40; x++) {
      expect(Math.abs(out[((H / 2) * W + x) * 4] - 127)).toBeLessThan(45);
    }
  });

  test('past the picture is its edge, or nothing', () => {
    const picture = noise();
    const held = readAll(picture, moved(-30, 0), { sharp: true });
    const edge = (100 * W + 0) * 4;
    expect([...held.slice(edge + 40, edge + 44)]).toEqual([
      ...picture.data.slice(edge, edge + 4),
    ]);
    const clear = readAll(picture, moved(-30, 0), { sharp: true, clear: true });
    expect(clear[edge + 40 + 3]).toBe(0);
    expect(clear[edge + 35 * 4 + 3]).toBe(255);
  });
});
