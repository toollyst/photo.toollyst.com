import { describe, expect, it } from 'vitest';
import { normalizeStroke } from '../../src/core/path/stroke';
import { applyAffine } from '../../src/core/place/affine';
import type { Stroke } from '../../src/core/types';
import { cloneSourceMover } from '../../src/retouch/clone-source';
import {
  copiedThrough,
  isShift,
  type Lay,
  landsFrom,
  layOf,
  laySaid,
} from '../../src/retouch/copied-through';
import { strokeShift } from '../../src/retouch/strokes';

const SIZE = { width: 200, height: 100 };
const stroke = (fromTransform?: unknown, from = { x: 0.25, y: 0.25 }) =>
  normalizeStroke({
    erase: false,
    size: 10,
    points: [0.5, 0.5, 0.6, 0.5],
    from,
    fromTransform,
  }) as Stroke;

describe('what a stroke copies, where it lands', () => {
  it('is whole pixels away, as the engine always had it, when it is only moved', () => {
    for (const x of [0.2512, 0.7487, 0.1, 0.3333]) {
      const each = stroke(undefined, { x, y: 0.1 + x / 3 });
      const go = copiedThrough(each, SIZE);
      const by = strokeShift(each, SIZE.width, SIZE.height);
      expect(go && isShift(go)).toBe(true);
      expect(go?.slice(4)).toEqual([-(by?.dx ?? 0) + 0, -(by?.dy ?? 0) + 0]);
    }
    expect(copiedThrough({ ...stroke(), from: undefined }, SIZE)).toBeNull();
  });

  it('is the way back of where each pixel reads from, turned and mirrored', () => {
    for (const how of [
      { width: 50, height: 50, angle: 0 },
      { width: 200, height: 200, angle: 0 },
      { width: 100, height: 100, angle: 30 },
      { width: -100, height: 100, angle: 0 },
      { width: -140, height: 60, angle: -75 },
    ]) {
      const each = stroke(how);
      const go = copiedThrough(each, SIZE);
      const back = cloneSourceMover(each, SIZE.width, SIZE.height);
      for (const at of [
        [100, 50],
        [131, 12],
        [3, 97],
      ] as [number, number][]) {
        const from = back?.(at) ?? [0, 0];
        const [x, y] = applyAffine(go ?? [1, 0, 0, 1, 0, 0], ...from);
        expect(x).toBeCloseTo(at[0], 9);
        expect(y).toBeCloseTo(at[1], 9);
      }
    }
  });

  it('is a pixel of another photo for one of the picture, or of its smaller copy', () => {
    const size = { width: 900, height: 600 };
    const whole = copiedThrough(stroke(), SIZE, { size, scale: 1 });
    // The place it is copied from lands where the stroke starts.
    expect(whole).toEqual([1, 0, 0, 1, 100 - 225, 50 - 150]);
    const copy = copiedThrough(
      stroke(),
      { width: 100, height: 50 },
      { size, scale: 0.5 },
    );
    expect(applyAffine(copy ?? [1, 0, 0, 1, 0, 0], 225, 150)).toEqual([50, 25]);
    expect(applyAffine(copy ?? [1, 0, 0, 1, 0, 0], 245, 150)).toEqual([60, 25]);
  });

  it('reads all that lands in a box, never more than a picture’s worth', () => {
    const box = { x: 90, y: 40, width: 20, height: 20 };
    const half = copiedThrough(
      stroke({ width: 50, height: 50, angle: 0 }),
      SIZE,
    );
    const from = landsFrom(box, half ?? [1, 0, 0, 1, 0, 0], SIZE);
    // Forty pixels each way, and those smoothed into them.
    expect(from).toEqual({ x: 24, y: -2, width: 52, height: 53 });
    // From an even place, as the whole picture is halved.
    expect([from?.x, from?.y].map((n) => Math.abs((n ?? 1) % 2))).toEqual([
      0, 0,
    ]);
    const tiny = copiedThrough(stroke({ width: 1, height: 1, angle: 0 }), SIZE);
    expect(landsFrom(box, tiny ?? [1, 0, 0, 1, 0, 0], SIZE)).toEqual({
      x: 0,
      y: 0,
      ...SIZE,
    });
  });
});

/** A 900 × 600 photo as it was taken, on its canvas. */
const TAKEN: Lay = {
  map: [1, 0, 0, 0, 1, 0, 0, 0, 1],
  size: { width: 900, height: 600 },
};

describe('what was copied from a photo cropped or turned since', () => {
  // Turned a quarter clockwise: its left edge is the top.
  const turned: Lay = {
    map: [0, -1, 1, 1, 0, 0, 0, 0, 1],
    size: { width: 600, height: 900 },
  };
  // Its right half.
  const cropped: Lay = {
    map: [2, 0, -1, 0, 1, 0, 0, 0, 1],
    size: { width: 450, height: 600 },
  };
  const at = { x: 0.6, y: 0.5 };
  /** The pixel at (540, 300) of it, and one 30 right and 10 down of that, on each canvas. */
  const pixels = {
    turned: [
      [300, 540],
      [290, 570],
    ],
    cropped: [
      [90, 300],
      [120, 310],
    ],
  } as const;

  it.each([
    ['turned', turned],
    ['cropped', cropped],
  ] as const)('%s: the same pixels land where they did', (name, now) => {
    const each = stroke({ width: 50, height: 50, angle: 0 }, at);
    const before = copiedThrough(each, SIZE, { ...TAKEN, scale: 1 });
    const after = copiedThrough(each, SIZE, {
      size: TAKEN.size,
      scale: 1,
      was: TAKEN,
      now,
    });
    if (!before || !after) throw new Error('copies nothing');
    const was = [
      [540, 300],
      [570, 310],
    ];
    for (const [i, [x, y]] of pixels[name].entries()) {
      const [px, py] = applyAffine(before, was[i][0], was[i][1]);
      const [qx, qy] = applyAffine(after, x, y);
      expect(qx).toBeCloseTo(px, 6);
      expect(qy).toBeCloseTo(py, 6);
    }
  });

  it('is pixel for pixel still where it was only cropped, and untouched where it wasn’t', () => {
    const each = stroke(undefined, at);
    const how = { size: TAKEN.size, scale: 1, was: TAKEN };
    const moved = copiedThrough(each, SIZE, { ...how, now: cropped });
    expect(moved && isShift(moved)).toBe(true);
    expect(copiedThrough(each, SIZE, { ...how, now: TAKEN })).toEqual(
      copiedThrough(each, SIZE, { size: TAKEN.size, scale: 1 }),
    );
  });

  it('is kept with the layer as it is said, and nothing else is read as one', () => {
    expect(layOf(laySaid(cropped))).toEqual(cropped);
    expect(laySaid(null)).toBe('');
    for (const said of ['', '[]', 'x', '[1,2,3]', null, 4]) {
      expect(layOf(said)).toBeNull();
    }
  });
});
