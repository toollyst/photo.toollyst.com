import { describe, expect, test } from 'vitest';

import {
  HANDLES,
  type Handle,
  movedBy,
  onItsSide,
  placeOf,
  resizedTo,
} from '../src/features/crop-tool/lib/frame';
import {
  GUIDES,
  guidePath,
  leans,
  WAYS,
  wayOf,
} from '../src/features/crop-tool/lib/guides';

const SIZE = { width: 1200, height: 800 };
const FRAME = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };

describe('a crop’s frame under a hand', () => {
  test('moves whole, no further than the photo', () => {
    expect(movedBy(FRAME, { x: 0.1, y: -0.1 })).toEqual({
      ...FRAME,
      x: 0.2 + 0.1,
      y: 0.1,
    });
    expect(movedBy(FRAME, { x: 3, y: -3 })).toEqual({ ...FRAME, x: 0.6, y: 0 });
  });

  test('has each side and corner where it is put, what is across from it staying', () => {
    for (const handle of HANDLES) {
      const across: Handle = [
        (0 - handle[0]) as Handle[0],
        (0 - handle[1]) as Handle[1],
      ];
      const was = placeOf(FRAME, handle);
      const to = { x: was.x + 0.07 * handle[0], y: was.y + 0.05 * handle[1] };
      const next = resizedTo(FRAME, handle, to, 0, SIZE);
      expect(placeOf(next, handle).x).toBeCloseTo(to.x);
      expect(placeOf(next, handle).y).toBeCloseTo(to.y);
      expect(placeOf(next, across).x).toBeCloseTo(placeOf(FRAME, across).x);
      expect(placeOf(next, across).y).toBeCloseTo(placeOf(FRAME, across).y);
    }
  });

  test('keeps its ratio, stays on the photo, and is never less than a pixel', () => {
    // 4:5 on 1200 × 800.
    const ratio = ((4 / 5) * 800) / 1200;
    for (const handle of HANDLES) {
      for (const to of [
        { x: 2, y: 2 },
        { x: -1, y: -1 },
        { x: 0.45, y: 0.31 },
      ]) {
        const next = resizedTo(FRAME, handle, to, ratio, SIZE);
        expect(next.width / next.height).toBeCloseTo(ratio);
        expect(next.x).toBeGreaterThan(-1e-9);
        expect(next.y).toBeGreaterThan(-1e-9);
        expect(next.x + next.width).toBeLessThan(1 + 1e-9);
        expect(next.y + next.height).toBeLessThan(1 + 1e-9);
        expect(next.width * SIZE.width).toBeGreaterThan(0.999);
        expect(next.height * SIZE.height).toBeGreaterThan(0.999);
      }
    }
    const least = resizedTo(FRAME, [1, 1], { x: 0, y: 0 }, 0, SIZE);
    expect(least.width * SIZE.width).toBeCloseTo(1);
    expect(least.height * SIZE.height).toBeCloseTo(1);
  });

  test('lies on its side round the same middle, as large as fits', () => {
    const next = onItsSide(FRAME, SIZE);
    // 480 × 320 was that, 320 × 480 is.
    expect(next.width * SIZE.width).toBeCloseTo(320);
    expect(next.height * SIZE.height).toBeCloseTo(480);
    expect(next.x + next.width / 2).toBeCloseTo(0.4);
    expect(next.y + next.height / 2).toBeCloseTo(0.4);
    const all = onItsSide({ x: 0, y: 0, width: 1, height: 1 }, SIZE);
    expect(all.height).toBeCloseTo(1);
    expect((all.width * 1200) / (all.height * 800)).toBeCloseTo(800 / 1200);
  });
});

/** Every number a path has. */
const numbers = (d: string) =>
  (d.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? []).map(Number);

describe('composition guides', () => {
  test('are lines in the frame, whatever its shape', () => {
    for (const guide of GUIDES) {
      for (const across of [0.4, 1, 1.5, 3]) {
        const d = guidePath(guide, across);
        expect(!!d).toBe(guide !== 'none');
        for (const n of numbers(d)) {
          expect(n).toBeGreaterThan(-1e-9);
          expect(n).toBeLessThan(1 + 1e-9);
        }
      }
    }
    // 45° on the photo: as far down as along.
    const [, , x, y] = numbers(guidePath('diagonal', 1.5));
    expect(x * 1.5).toBeCloseTo(y);
  });

  test('that lean one way are others turned; the rest are the same', () => {
    for (const guide of GUIDES) {
      const ways = new Set(
        Array.from({ length: WAYS }, (_, way) => wayOf(guide, way)),
      );
      expect(ways.size).toBe(
        guide === 'spiral' ? 4 : guide === 'triangle' ? 2 : 1,
      );
      expect(ways.size > 1).toBe(leans(guide));
    }
  });
});
