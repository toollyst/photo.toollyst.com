import { describe, expect, test } from 'vitest';

import { boxFrom } from '../src/features/area-tools/lib/box';
import { KeysHeld } from '../src/features/area-tools/lib/keys';
import { goesRound, thinned } from '../src/features/area-tools/lib/outline';

const at = (x: number, y: number) => ({ x, y });
const FREE = { fit: 'free' } as const;

import { toEighth } from '../src/shared/lib/eighths';

describe('the box a hand draws', () => {
  test('is from the pixel pressed to the one let go of, whichever way it went', () => {
    const box = { x: 10, y: 20, width: 21, height: 11 };
    expect(boxFrom(at(10.7, 20.1), at(30.2, 30.9), FREE)).toEqual(box);
    expect(boxFrom(at(30.2, 30.9), at(10.7, 20.1), FREE)).toEqual(box);
    expect(boxFrom(at(30.2, 20.1), at(10.7, 30.9), FREE)).toEqual(box);
    // One pixel is a box too, and it may start and end off the picture.
    expect(boxFrom(at(3.2, 4.4), at(3.9, 4.6), FREE)).toEqual({
      x: 3,
      y: 4,
      width: 1,
      height: 1,
    });
    expect(boxFrom(at(-4.5, -2), at(2.5, 3), FREE)).toEqual({
      x: -5,
      y: -2,
      width: 8,
      height: 6,
    });
  });

  test('is square as far as the hand went, and out from its middle', () => {
    const square = { square: true };
    expect(boxFrom(at(10, 10), at(29.5, 14), FREE, square)).toEqual({
      x: 10,
      y: 10,
      width: 20,
      height: 20,
    });
    // Up and to the left, the pixel pressed stays its far corner.
    expect(boxFrom(at(10, 10), at(7, 0), FREE, square)).toEqual({
      x: 0,
      y: 0,
      width: 11,
      height: 11,
    });
    expect(
      boxFrom(at(50, 50), at(59, 45), FREE, { square: true, middle: true }),
    ).toEqual({ x: 41, y: 41, width: 19, height: 19 });
    expect(boxFrom(at(50, 50), at(45, 57), FREE, { middle: true })).toEqual({
      x: 45,
      y: 43,
      width: 11,
      height: 15,
    });
  });

  test('keeps a ratio, or is the pixels asked for where the hand is', () => {
    const ratio = { fit: 'ratio', width: 3, height: 2 } as const;
    expect(boxFrom(at(0, 0), at(29, 5), ratio)).toMatchObject({
      width: 30,
      height: 20,
    });
    expect(boxFrom(at(0, 0), at(5, 19), ratio)).toMatchObject({
      width: 30,
      height: 20,
    });
    const size = { fit: 'size', width: 1, height: 400 } as const;
    expect(boxFrom(at(5, 5), at(12.4, 9.9), size)).toEqual({
      x: 12,
      y: 9,
      width: 1,
      height: 400,
    });
    expect(
      boxFrom(at(5, 5), at(12.4, 200), { ...size, width: 5 }, { middle: true }),
    ).toEqual({ x: 10, y: 1, width: 5, height: 400 });
  });
});

describe('⇧ and ⌥', () => {
  const none = { shift: false, alt: false };
  const shift = { shift: true, alt: false };
  const alt = { shift: false, alt: true };

  test('held as a shape begins say how it combines, once let go of they shape it', () => {
    const keys = new KeysHeld();
    expect(keys.press(shift, true)).toBe('add');
    expect(keys.shaping(shift)).toEqual(none);
    // ⌥ pressed now is new: from its middle.
    expect(keys.shaping({ shift: true, alt: true })).toEqual(alt);
    expect(keys.shaping(none)).toEqual(none);
    expect(keys.shaping(shift)).toEqual(shift);
    expect(keys.press(alt, true)).toBe('subtract');
    expect(keys.press({ shift: true, alt: true }, true)).toBe('intersect');
    expect(keys.press(none, true)).toBeNull();
  });

  test('with nothing selected only shape it, held before or not', () => {
    const keys = new KeysHeld();
    expect(keys.press(shift, false)).toBeNull();
    expect(keys.shaping(shift)).toEqual(shift);
  });
});

describe('an outline of pieces', () => {
  const size = { width: 1000, height: 500 };

  test('goes round something by its line, not by how many pieces it took', () => {
    const circle = Array.from({ length: 100 }, (_, i) => ({
      x: 0.5 + 0.1 * Math.cos((i * Math.PI) / 50),
      y: 0.5 + 0.2 * Math.sin((i * Math.PI) / 50),
    }));
    expect(goesRound(circle, size)).toBe(true);
    expect(goesRound([at(0.1, 0.1), at(0.5, 0.1), at(0.5, 0.4)], size)).toBe(
      true,
    );
    // Two points, a line, a line there and back, the same place.
    for (const points of [
      [at(0.1, 0.1), at(0.5, 0.1)],
      [at(0.1, 0.1), at(0.3, 0.2), at(0.5, 0.3)],
      [at(0.1, 0.1), at(0.5, 0.3), at(0.3, 0.2), at(0.1, 0.1)],
      [at(0.1, 0.1), at(0.1001, 0.1), at(0.1, 0.1002)],
    ]) {
      expect(goesRound(points, size)).toBe(false);
    }
  });

  test('is thinned to half a pixel of the picture, its ends as they were', () => {
    const wave = Array.from({ length: 5000 }, (_, i) => ({
      x: i / 5000,
      y: 0.5 + (0.1 * Math.sin(i / 200) * 500) / 500,
    }));
    const thin = thinned(wave, size);
    expect(thin.length).toBeLessThan(200);
    expect(thin[0]).toEqual(wave[0]);
    expect(thin.at(-1)?.x).toBeCloseTo(wave[4999].x, 12);
    // Every point is by the thinned line.
    for (let i = 0; i < wave.length; i += 37) {
      const p = { x: wave[i].x * 1000, y: wave[i].y * 500 };
      const nearest = Math.min(
        ...thin.slice(1).map((b, k) => {
          const a = thin[k];
          const [ax, ay, bx, by] = [
            a.x * 1000,
            a.y * 500,
            b.x * 1000,
            b.y * 500,
          ];
          const l = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = Math.max(
            0,
            Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - ay) * (by - ay)) / l),
          );
          return Math.hypot(p.x - ax - t * (bx - ax), p.y - ay - t * (by - ay));
        }),
      );
      expect(nearest).toBeLessThanOrEqual(0.5 + 1e-6);
    }
  });

  test('turns to the nearest eighth in the picture’s own pixels', () => {
    // 45° on a picture twice as wide as high.
    const to = toEighth(at(0.5, 0.5), at(0.6, 0.68), size);
    expect((to.x - 0.5) * 1000).toBeCloseTo((to.y - 0.5) * 500, 9);
    const flat = toEighth(at(0.5, 0.5), at(0.7, 0.51), size);
    expect(flat).toEqual({ x: expect.closeTo(0.7, 9), y: 0.5 });
  });
});
