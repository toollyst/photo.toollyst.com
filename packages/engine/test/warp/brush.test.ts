import { describe, expect, test } from 'vitest';
import type { LiquifyMode, Stroke } from '../../src/core/types';
import { type BrushRules, FieldBrush, untouched } from '../../src/warp/brush';
import { readCells } from '../../src/warp/field';

const [W, H] = [6000, 4000];

const stroke = (
  points: number[],
  mode: LiquifyMode,
  more: Partial<Stroke> = {},
): Stroke => ({
  erase: false,
  size: 10,
  points,
  mode,
  strength: 100,
  ...more,
});

const NOW: BrushRules = { sharp: true };

function laid(strokes: readonly Stroke[], rules = NOW) {
  const bent = untouched(W, H, rules);
  const brush = new FieldBrush(bent, { width: W, height: H }, rules);
  for (const each of strokes) brush.lay(each);
  /** How far the place (0–1) reads from, in the photo's pixels. */
  const at = (x: number, y: number) => {
    const { width, height, dx, dy } = bent;
    return [dx, dy].map(
      (plane) =>
        (readCells(plane, width, height, x * width, y * height) * W) / width,
    );
  };
  return { bent, at };
}

const line = (x0: number, y0: number, x1: number, y1: number, steps = 40) =>
  Array.from({ length: steps + 1 }, (_, i) => [
    x0 + ((x1 - x0) * i) / steps,
    y0 + ((y1 - y0) * i) / steps,
  ]).flat();

describe('liquify’s brushes', () => {
  test('a push takes what was under its middle to where it ends', () => {
    // 100 px to the right, a brush of 400.
    const { at } = laid([stroke(line(0.5, 0.5, 0.5 + 100 / W, 0.5), 'push')]);
    const [dx, dy] = at(0.5 + 100 / W, 0.5);
    expect(dx).toBeCloseTo(-100, 0);
    expect(Math.abs(dy)).toBeLessThan(0.5);
    // Past its brush nothing moves.
    expect(at(0.5, 0.5 + 210 / H)).toEqual([0, 0]);
  });

  test('a push to the left of its way, and to the right', () => {
    const up = line(0.5, 0.52, 0.5, 0.5);
    const left = laid([stroke(up, 'push-left', { size: 20 })]).at(0.5, 0.51);
    const right = laid([stroke(up, 'push-right', { size: 20 })]).at(0.5, 0.51);
    // What was to the right shows: the picture went left.
    expect(left[0]).toBeGreaterThan(30);
    expect(right[0]).toBeCloseTo(-left[0], 1);
  });

  test('held where it is, a brush goes on; each has its other way', () => {
    const held = (n: number, mode: LiquifyMode) =>
      laid([
        stroke(Array.from({ length: n }, () => [0.5, 0.5]).flat(), mode, {
          strength: 40,
        }),
      ]).at(0.5 + 80 / W, 0.5);
    const [once] = held(1, 'bloat');
    const [longer] = held(6, 'bloat');
    // Swollen, a place shows what is nearer the middle.
    expect(once).toBeLessThan(-2);
    expect(longer).toBeLessThan(once * 2);
    expect(held(6, 'pucker')[0]).toBeGreaterThan(10);
    expect(held(6, 'twirl')[1]).toBeCloseTo(-held(6, 'untwirl')[1], 0);
    expect(Math.abs(held(6, 'twirl')[1])).toBeGreaterThan(10);
  });

  test('restored to the end, nothing is left of it', () => {
    const push = stroke(line(0.4, 0.5, 0.45, 0.5), 'push');
    const rub = stroke(
      Array.from({ length: 6 }, (_, i) =>
        i % 2 ? line(0.5, 0.5, 0.35, 0.5) : line(0.35, 0.5, 0.5, 0.5),
      ).flat(),
      'restore',
      { size: 30 },
    );
    const { bent } = laid([push, rub]);
    expect(bent.dx.some((v) => v !== 0)).toBe(false);
    expect(bent.dy.some((v) => v !== 0)).toBe(false);
  });

  test('smoothed, it is moved as far but no longer rough', () => {
    const rough = [0, 1, 2, 3, 4, 5].map((i) =>
      stroke(
        line(0.45 + i * 0.015, 0.5, 0.45 + i * 0.015, 0.5 + (i % 2) * 0.01),
        'push',
        { size: 3 },
      ),
    );
    const over = stroke(line(0.42, 0.505, 0.56, 0.505), 'smooth', { size: 12 });
    const bends = ({ bent }: ReturnType<typeof laid>) => {
      let sum = 0;
      for (let i = 1; i < bent.dy.length; i++)
        sum += Math.abs(bent.dy[i] - bent.dy[i - 1]);
      return sum;
    };
    expect(bends(laid([...rough, over]))).toBeLessThan(
      0.6 * bends(laid(rough)),
    );
  });

  test('a frozen place stays as it was, moved before or not, until it is thawed', () => {
    const push = stroke(line(0.4, 0.5, 0.45, 0.5), 'push');
    const freeze = stroke(line(0.38, 0.5, 0.5, 0.5), 'freeze', {
      size: 20,
      soft: 20,
    });
    const again = stroke(line(0.42, 0.48, 0.42, 0.55), 'push');
    const before = laid([push]);
    const after = laid([push, freeze, again]);
    expect(after.at(0.43, 0.5)).toEqual(before.at(0.43, 0.5));
    const thawed = laid([push, freeze, { ...freeze, mode: 'thaw' }, again]);
    expect(thawed.at(0.42, 0.53)[1]).toBeLessThan(-20);
  });

  test('what is frozen swaps with what isn’t', () => {
    const freeze = stroke([0.3, 0.5], 'freeze', { size: 20, soft: 20 });
    const all = stroke([0.5, 0.5], 'invert', { size: 500, soft: 1 });
    const push = (x: number) => stroke(line(x, 0.5, x + 0.02, 0.5), 'push');
    const { at } = laid([freeze, all, push(0.3), push(0.7)]);
    expect(at(0.32, 0.5)[0]).toBeLessThan(-80);
    expect(at(0.72, 0.5)).toEqual([0, 0]);
    // Swapped again, it is as it was.
    const back = laid([freeze, all, all, push(0.3), push(0.7)]);
    expect(back.at(0.3, 0.5)).toEqual([0, 0]);
    expect(back.at(0.72, 0.5)[0]).toBeLessThan(-80);
  });

  test('with its edges held, nothing comes from past the picture', () => {
    const push = stroke(line(0, 0.5, 0.1, 0.5), 'push', { size: 20 });
    const free = laid([push]);
    const held = laid([push], { ...NOW, pinned: true });
    const from = ({ bent }: ReturnType<typeof laid>) => {
      let least = 0;
      for (let y = 0; y < bent.height; y++)
        for (let x = 0; x < bent.width; x++)
          least = Math.min(least, x + 0.5 + bent.dx[y * bent.width + x]);
      return least;
    };
    expect(from(free)).toBeLessThan(-20);
    expect(from(held)).toBeGreaterThan(-1);
  });

  test('harder, more of the brush moves alike', () => {
    const push = (soft?: number) =>
      laid([
        stroke(line(0.5, 0.5, 0.5 + 40 / W, 0.5), 'push', {
          ...(soft ? { soft } : {}),
        }),
      ]).at(0.5 + 20 / W, 0.5 + 100 / H)[0];
    expect(push(10)).toBeLessThan(push(100) * 1.5);
    expect(push(100)).toBeCloseTo(push(), 5);
  });

  test('a pen that presses less moves less', () => {
    const points = line(0.5, 0.5, 0.51, 0.5);
    const with_ = (pressure: number, brush: Stroke['brush']) =>
      laid([
        stroke(points, 'push', {
          pressure: Array.from({ length: points.length / 2 }, () => pressure),
          brush,
        }),
      ]);
    const [full] = with_(1, { pressureOpacity: true }).at(0.51, 0.5);
    const [less] = with_(0.3, { pressureOpacity: true }).at(0.51, 0.5);
    expect(less).toBeGreaterThan(full * 0.5);
    const beside = [0.51, 0.5 + 120 / H] as const;
    expect(with_(0.3, { pressureSize: true }).at(...beside)[0]).toBe(0);
    expect(with_(1, { pressureSize: true }).at(...beside)[0]).toBeLessThan(-5);
  });

  test.each([
    [6000, 4000, 20],
    [11648, 8736, 60],
  ])('on %i × %i, a brush of %i px is round', (width, height, px) => {
    const size = (100 * px) / height;
    const one = stroke(line(0.5, 0.5, 0.5 + px / 4 / width, 0.5, 8), 'push', {
      size,
    });
    const bent = untouched(width, height, NOW);
    new FieldBrush(bent, { width, height }, NOW).lay(one);
    // The same brush on a picture its field has 32 cells across it of.
    const square = { width: px * 32, height: px * 32 };
    const fine = untouched(square.width, square.height, NOW);
    new FieldBrush(fine, square, NOW).lay({
      ...one,
      size: 100 / 32,
      points: line(0.5, 0.5, 0.5 + 1 / 128, 0.5, 8),
    });
    for (const [x, y] of [
      [0, 0],
      [0.25, 0],
      [0.25, 0.25],
      [0, 0.3],
      [-0.2, 0.1],
    ]) {
      const mine =
        (readCells(
          bent.dx,
          bent.width,
          bent.height,
          (0.5 + (x * px) / width) * bent.width,
          (0.5 + (y * px) / height) * bent.height,
        ) *
          width) /
        bent.width;
      const truth =
        (readCells(
          fine.dx,
          fine.width,
          fine.height,
          (0.5 + x / 32) * fine.width,
          (0.5 + y / 32) * fine.height,
        ) *
          px *
          32) /
        fine.width;
      expect(Math.abs(mine - truth)).toBeLessThan(0.5);
    }
  });

  test.each(['push', 'push-left', 'twirl', 'restore', 'freeze'] as const)(
    '%s gone on with as the hand draws it is as laid at once',
    (mode) => {
      const first = stroke(line(0.3, 0.3, 0.5, 0.5), 'push', { size: 25 });
      const way = Array.from({ length: 60 }, (_, i) => [
        0.3 + i * 0.004,
        0.4 + 0.05 * Math.sin(i / 5),
      ]).flat();
      const whole = laid([first, stroke(way, mode)]);
      const bent = untouched(W, H, NOW);
      const brush = new FieldBrush(bent, { width: W, height: H }, NOW);
      brush.lay(first);
      let so: Parameters<FieldBrush['goOn']>[1] = null;
      for (const n of [1, 2, 7, 8, 30, 31, 60]) {
        so = brush.goOn(stroke(way.slice(0, n * 2), mode), so);
      }
      expect(bent.dx).toEqual(whole.bent.dx);
      expect(bent.dy).toEqual(whole.bent.dy);
      expect(bent.held).toEqual(whole.bent.held);
    },
  );

  test('a large soft brush on a coarse field moves as it does on a fine one, and a small one after it leaves that as it was', () => {
    const large = [
      stroke(line(0.4, 0.4, 0.5, 0.52), 'push', { size: 60 }),
      stroke(line(0.55, 0.5, 0.55, 0.5, 6), 'twirl', { size: 80 }),
    ];
    // One that moves nothing, and has the field as fine as it gets.
    const tiny = stroke([0.01, 0.01], 'restore', { size: 0.2 });
    const coarse = laid(large);
    const fine = laid([tiny, ...large]);
    const after = laid([...large, tiny]);
    expect([coarse, fine, after].map(({ bent }) => bent.width)).toEqual([
      342, 3078, 3078,
    ]);
    const apart = (a: ReturnType<typeof laid>, b: ReturnType<typeof laid>) => {
      let most = 0;
      for (let x = 0.2; x < 0.9; x += 0.013) {
        for (let y = 0.1; y < 0.9; y += 0.017) {
          const [p, q] = [a.at(x, y), b.at(x, y)];
          most = Math.max(most, Math.hypot(p[0] - q[0], p[1] - q[1]));
        }
      }
      return most;
    };
    // In the photo's pixels, of 24 million: next to nothing of the 786 it goes at most.
    expect(apart(coarse, fine)).toBeLessThan(3);
    // Not a thousandth of one: what was moved, and frozen, isn't touched by it.
    expect(apart(coarse, after)).toBeLessThan(0.001);
  });
});
