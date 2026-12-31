import { describe, expect, test } from 'vitest';
import type { Stroke } from '../../src/core/types';
import { seededRandom } from '../../src/render/random';
import { liquifyField } from '../../src/render/strokes/liquify';
import { finish } from '../../src/selection/edging/plane';
import { type LiveBend, type LivePicture, LiveWarp } from '../../src/warp/live';
import { readSteps } from '../../src/warp/read';

const [W, H] = [420, 280];
const RULES = { sharp: true, pinned: true };

const random = seededRandom(3);
const base = Uint8ClampedArray.from({ length: W * H * 4 }, (_, i) =>
  i % 4 === 3 ? 255 : random() * 256,
);
const picture: LivePicture = {
  view: { width: W, height: H, left: 0, top: 0, scaleX: 1, scaleY: 1 },
  size: { width: W, height: H },
  base,
  under: null,
};

const way = (n: number, y: number, mode: Stroke['mode'] = 'push'): Stroke => ({
  erase: false,
  size: 25,
  points: Array.from({ length: n }, (_, i) => [
    0.3 + i * 0.006,
    y + 0.03 * Math.sin(i / 4),
  ]).flat(),
  mode,
  strength: 80,
});

const strokes = (
  list: readonly (readonly [number, Stroke])[],
  live: readonly [number, Stroke] | null = null,
): LiveBend => {
  const told = ([id, stroke]: readonly [number, Stroke]) => ({ id, stroke });
  return {
    kind: 'strokes',
    strokes: list.map(told),
    live: live && told(live),
    rules: RULES,
    amount: 100,
  };
};

/** The photo as it is drawn with them. */
function drawn(list: readonly Stroke[]) {
  const field = liquifyField(list, W, H, RULES);
  const out = base.slice();
  if (!field) return out;
  const box = { left: 0, top: 0, right: W, bottom: H };
  const part = { data: base, left: 0, top: 0, wide: W, high: H };
  finish(
    readSteps(part, field, { width: W, height: H }, box, out, { sharp: true }),
  );
  return out;
}

/** What the view shows: each box laid on what was there. */
class Seen {
  readonly data = base.slice();
  readonly live = new LiveWarp();
  constructor() {
    this.live.setPicture(picture);
  }
  bend(bend: LiveBend, moving = false) {
    const box = this.live.bend(bend, { moving, all: false });
    const made = box && this.live.pixels(box, 1);
    if (!made) return box;
    for (let y = 0; y < made.height; y++) {
      this.data.set(
        made.data.subarray(y * made.width * 4, (y + 1) * made.width * 4),
        ((made.box.top + y) * W + made.box.left) * 4,
      );
    }
    return made.box;
  }
}

const off = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let most = 0;
  for (let i = 0; i < a.length; i++)
    most = Math.max(most, Math.abs(a[i] - b[i]));
  return most;
};

describe('the photo as a hand bends it', () => {
  test('a stroke as it goes on is what the photo is drawn with, all along', () => {
    const seen = new Seen();
    const first = way(20, 0.6);
    seen.bend(strokes([[1, first]]));
    expect(off(seen.data, drawn([first]))).toBeLessThanOrEqual(1);
    for (const n of [1, 3, 4, 12, 30]) {
      const box = seen.bend(strokes([[1, first]], [2, way(n, 0.4)]), true);
      if (n > 1) expect(box).not.toBeNull();
      expect(off(seen.data, drawn([first, way(n, 0.4)]))).toBeLessThanOrEqual(
        1,
      );
    }
    // Let go of: nothing is another.
    const now = [
      [1, first],
      [2, way(30, 0.4)],
    ] as const;
    expect(seen.bend(strokes(now))).toBeNull();
    // And the next goes on from there.
    seen.bend(strokes(now, [3, way(9, 0.5, 'restore')]), true);
    expect(
      off(seen.data, drawn([first, way(30, 0.4), way(9, 0.5, 'restore')])),
    ).toBeLessThanOrEqual(1);
  });

  test('taken back, it is as it was', () => {
    const seen = new Seen();
    const [a, b] = [way(20, 0.6), way(25, 0.4)];
    seen.bend(strokes([[1, a]]));
    seen.bend(
      strokes([
        [1, a],
        [2, b],
      ]),
    );
    seen.bend(strokes([[1, a]]));
    expect(off(seen.data, drawn([a]))).toBeLessThanOrEqual(1);
    seen.bend(strokes([]));
    expect(off(seen.data, base)).toBe(0);
  });

  test('only where the hand is is worked out', () => {
    const seen = new Seen();
    seen.bend(strokes([[1, way(30, 0.7)]]));
    const box = seen.bend(strokes([[1, way(30, 0.7)]], [2, way(6, 0.2)]), true);
    expect((box?.right ?? W) - (box?.left ?? 0)).toBeLessThan(0.35 * W);
    expect(box?.bottom).toBeLessThan(0.5 * H);
  });

  test('coarsely, it is the same picture with fewer pixels', () => {
    const live = new LiveWarp();
    const soft = base.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        soft.fill(40 + (x + y) / 4, (y * W + x) * 4, (y * W + x) * 4 + 3);
    live.setPicture({ ...picture, base: soft });
    const box = live.bend(strokes([[1, way(30, 0.5)]]), {
      moving: true,
      all: false,
    });
    if (!box) throw new Error('nothing moved');
    const [fine, coarse] = [1, 3].map((every) => live.pixels(box, every));
    if (!fine || !coarse) throw new Error('no pixels');
    let most = 0;
    for (let j = 0; j < coarse.height - 1; j++)
      for (let i = 0; i < coarse.width - 1; i++) {
        const a = coarse.data[(j * coarse.width + i) * 4];
        const b = fine.data[((j * 3 + 1) * fine.width + i * 3 + 1) * 4];
        most = Math.max(most, Math.abs(a - b));
      }
    expect(most).toBeLessThanOrEqual(2);
  });

  test('on a layer, what is under it shows where it was', () => {
    const live = new LiveWarp();
    const alone = base.slice();
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const at = (y * W + x) * 4;
        const on = x > 100 && x < 200 && y > 80 && y < 200;
        alone.set(on ? [250, 10, 10, 255] : [0, 0, 0, 0], at);
      }
    const under = new Uint8ClampedArray(W * H * 4).fill(255);
    for (let i = 0; i < W * H; i++) under.set([10, 10, 250], i * 4);
    live.setPicture({ ...picture, base: alone, under });
    // Its right edge pushed in.
    const push: Stroke = {
      erase: false,
      size: 30,
      points: [200 / W, 0.5, 180 / W, 0.5],
      mode: 'push',
      strength: 100,
    };
    const box = live.bend(strokes([[1, push]]), { moving: false, all: false });
    const made = box && live.pixels(box, 1);
    if (!made) throw new Error('nothing moved');
    const at = (x: number, y: number) => {
      const i = ((y - made.box.top) * made.width + x - made.box.left) * 4;
      return [...made.data.slice(i, i + 4)];
    };
    expect(at(192, 140)).toEqual([10, 10, 250, 255]);
    expect(at(170, 140)).toEqual([250, 10, 10, 255]);
  });

  test('pins and planes: the whole picture, coarser cells while they move', () => {
    const live = new LiveWarp();
    live.setPicture(picture);
    const st = (points: number[]) => ({ erase: false, size: 1, points });
    const pins: LiveBend = {
      kind: 'pins',
      pins: [st([0.2, 0.5]), st([0.6, 0.5, 0.65, 0.55]), st([0.9, 0.9])],
      mode: 'rigid',
      reach: 1,
    };
    const box = live.bend(pins, { moving: true, all: false });
    expect(box).toEqual({ left: 0, top: 0, right: W, bottom: H });
    // None moved: the picture as it is.
    const still: LiveBend = { ...pins, pins: [st([0.2, 0.5])] };
    const all = live.bend(still, { moving: false, all: false });
    const made = all && live.pixels(all, 1);
    expect(off(made?.data ?? [], base)).toBe(0);
  });

  test('only what may be bent is, as much of it as may', () => {
    const live = new LiveWarp();
    const within = new Uint8Array(W * H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        within[y * W + x] = x < W / 2 - 20 ? 255 : x < W / 2 ? 128 : 0;
    live.setPicture({ ...picture, within });
    const stroke = way(40, 0.5);
    const box = live.bend(strokes([[1, stroke]]), { moving: false, all: true });
    const made = box && live.pixels(box, 1);
    if (!made) throw new Error('nothing drawn');
    const whole = drawn([stroke]);
    for (let y = 0; y < made.height; y += 3) {
      for (let x = 0; x < made.width; x += 3) {
        const at = ((made.box.top + y) * W + made.box.left + x) * 4;
        const m = within[at / 4] / 255;
        const want = whole[at] * m + base[at] * (1 - m);
        const got = made.data[(y * made.width + x) * 4];
        expect(Math.abs(got - want)).toBeLessThanOrEqual(1);
      }
    }
  });
});
