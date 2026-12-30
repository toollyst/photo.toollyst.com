import { describe, expect, it } from 'vitest';

import type {
  EdgeBrush,
  EdgeStroke,
} from '../../../src/selection/edging/brushes';
import { EdgeWork, laidSize } from '../../../src/selection/edging/edged';
import { onlyIn, PixelBlocks } from '../../../src/selection/edging/pixels';
import { finish } from '../../../src/selection/edging/plane';
import {
  copied,
  laidOver,
  Strokes,
} from '../../../src/selection/edging/strokes';
import { distanceToShape, invert } from '../../../src/style/alpha';
import {
  errorOver,
  GROUNDS,
  HAIR,
  hair,
  hairAlpha,
  inCells,
  readerOf,
  type Scene,
  unlike,
} from './scenes';

const { width: W, height: H } = HAIR;
const CENTER = { x: W / 2, y: H * 0.62, r: H * 0.3 };

/** A stroke along the crown, `out` px off the head, from one angle to another (0–1 of the way over it). */
function arc(
  brush: EdgeBrush,
  reach: number,
  out: number,
  from = 0.05,
  to = 0.95,
): EdgeStroke {
  const points: number[] = [];
  const many = Math.max(2, Math.round((to - from) * 160));
  for (let k = 0; k <= many; k++) {
    const a = -Math.PI * (from + ((to - from) * k) / many);
    points.push(
      (CENTER.x + Math.cos(a) * (CENTER.r + out)) / W,
      (CENTER.y + Math.sin(a) * (CENTER.r + out)) / H,
    );
  }
  return { brush, size: (200 * reach) / H, points };
}

/** The mask with every hair gone: the head alone, a little larger and soft. */
function hairless(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(W * H);
  for (let y = 0, p = 0; y < H; y++) {
    for (let x = 0; x < W; x++, p++) {
      const off = CENTER.r - Math.hypot(x + 0.5 - CENTER.x, y + 0.5 - CENTER.y);
      out[p] = 255 * (off / 5 + 0.5);
    }
  }
  return out;
}

const strokesOn = (scene: Scene, mask: Uint8ClampedArray) =>
  new Strokes(
    { width: W, height: H },
    new PixelBlocks({ width: W, height: H }, readerOf(scene)),
    mask,
  );

/** The mask with these strokes on it. */
function painted(scene: Scene, mask: Uint8ClampedArray, strokes: EdgeStroke[]) {
  const all = strokesOn(scene, mask);
  finish(all.lays(strokes, mask));
  return laid(all, mask);
}

function laid(strokes: Strokes, mask: Uint8ClampedArray) {
  const out = new Uint8Array(mask);
  laidOver(out, mask, strokes.tiles, { width: W, height: H });
  return out;
}

/** Whether a pixel is under a stroke along the crown, well in. */
const under = (reach: number, out: number) => (p: number) => {
  const [x, y] = [(p % W) + 0.5 - CENTER.x, Math.floor(p / W) + 0.5 - CENTER.y];
  const far = Math.hypot(x, y);
  const a = -Math.atan2(y, x) / Math.PI;
  return a > 0.06 && a < 0.94 && Math.abs(far - CENTER.r - out) < reach;
};

describe('an edge found again under a brush', () => {
  const truth = hairAlpha();
  const cells = inCells(truth, W, H);
  const bare = hairless();

  it.each(GROUNDS)(
    'brings back hair the mask had none of, %s ground',
    (ground) => {
      const scene = hair(ground);
      const stroke = arc('find', 38, 28);
      const off = (data: ArrayLike<number>) =>
        errorOver(data, truth, under(38, 28));
      const before = off(bare);
      const once = painted(scene, bare, [stroke]);
      const thrice = painted(scene, bare, [stroke, stroke, stroke]);
      expect(off(once)).toBeLessThan(before);
      expect(off(thrice)).toBeLessThan(before * 0.4);
      // Another time finds no more.
      const again = painted(scene, bare, [stroke, stroke, stroke, stroke]);
      expect(unlike(again, thrice)).toBe(0);
      // Where the mask was about right it is better still.
      expect(off(painted(scene, cells, [stroke]))).toBeLessThan(off(cells) / 2);
    },
  );

  it('put back and found again is as it was found the first time', () => {
    const scene = hair('dark');
    const stroke = arc('find', 38, 28);
    const over = arc('back', 60, 28, 0.02, 0.98);
    const once = painted(scene, bare, [stroke]);
    const back = painted(scene, bare, [stroke, stroke, stroke, over]);
    expect(unlike(back, bare)).toBe(0);
    const anew = painted(scene, bare, [stroke, stroke, over, stroke]);
    expect(unlike(anew, once)).toBe(0);
  });

  it('six strokes one after another do about what one does', () => {
    for (const ground of GROUNDS) {
      const scene = hair(ground);
      const six = Array.from({ length: 6 }, (_, k) =>
        arc(
          'find',
          38,
          28,
          0.05 + 0.15 * k - 0.01,
          0.05 + 0.15 * (k + 1) + 0.01,
        ),
      );
      for (const mask of [cells, bare]) {
        const off = (strokes: EdgeStroke[]) =>
          errorOver(painted(scene, mask, strokes), truth, under(36, 28));
        expect(off(six)).toBeLessThan(off([arc('find', 38, 28)]) * 1.2);
      }
    }
  });

  it('a small stroke between large ones changes only what is under it, for the better', () => {
    const scene = hair('pattern');
    const large = [
      arc('find', 38, 28, 0.08, 0.32),
      arc('find', 38, 28, 0.42, 0.64),
    ];
    const small = arc('find', 12, 20, 0.33, 0.41);
    const first = painted(scene, cells, large);
    const then = painted(scene, cells, [...large, small]);
    const [cx, cy] = [CENTER.x, CENTER.y];
    let outside = 0;
    for (let p = 0; p < then.length; p++) {
      if (then[p] === first[p]) continue;
      const [x, y] = [(p % W) + 0.5 - cx, Math.floor(p / W) + 0.5 - cy];
      const a = -Math.atan2(y, x) / Math.PI;
      const far = Math.abs(Math.hypot(x, y) - CENTER.r - 20);
      if (far > 13 || a < 0.31 || a > 0.43) outside++;
    }
    expect(outside).toBe(0);
    const near = (p: number) => {
      const [x, y] = [(p % W) + 0.5 - cx, Math.floor(p / W) + 0.5 - cy];
      const a = -Math.atan2(y, x) / Math.PI;
      return (
        a > 0.33 && a < 0.41 && Math.abs(Math.hypot(x, y) - CENTER.r - 20) < 12
      );
    };
    expect(errorOver(then, truth, near)).toBeLessThanOrEqual(
      errorOver(first, truth, near),
    );
  });

  it('comes in slowly at its edge: no line where it ends', () => {
    const scene = hair('pattern');
    const out = painted(scene, cells, [arc('find', 60, 0)]);
    const alpha = { data: cells, width: W, height: H };
    const [away, within] = [
      distanceToShape(alpha),
      distanceToShape(invert(alpha)),
    ];
    const steps: number[] = [];
    for (let p = W; p < out.length - W; p++) {
      if (out[p] !== cells[p] || Math.max(away[p], within[p]) < 40) continue;
      for (const q of [p - 1, p + 1, p - W, p + W]) {
        if (out[q] !== cells[q]) steps.push(Math.abs(out[q] - out[p]));
      }
    }
    steps.sort((a, b) => a - b);
    expect(steps.length).toBeGreaterThan(300);
    expect(steps[Math.floor(steps.length * 0.95)]).toBeLessThanOrEqual(8);
  });
});

describe('an edge painted', () => {
  const scene = hair('bright');
  const cells = inCells(hairAlpha(), W, H);

  it('is all in where it is added and all out where it is taken, a pixel’s edge smooth', () => {
    const line = (brush: EdgeBrush, y: number): EdgeStroke => ({
      brush,
      size: (100 * 3) / H,
      points: [100.5 / W, y / H, 500.5 / W, y / H],
    });
    const added = painted(scene, cells, [line('add', 60.5)]);
    const at = (data: Uint8Array, x: number, y: number) => data[y * W + x];
    expect([58, 59, 60, 61, 62].map((y) => at(added, 300, y))).toEqual([
      0, 255, 255, 255, 0,
    ]);
    const taken = painted(scene, cells, [
      {
        ...line('take', 560.5),
        points: [500 / W, 560.5 / H, 700 / W, 560.5 / H],
      },
    ]);
    expect([558, 559, 560, 561, 562].map((y) => at(taken, 600, y))).toEqual([
      255, 0, 0, 0, 255,
    ]);
  });

  it('works out only what changed, and says the same as from the start', () => {
    const strokes = [
      arc('find', 38, 28, 0.05, 0.4),
      arc('add', 9, 60, 0.3, 0.6),
      arc('find', 30, 40, 0.35, 0.7),
      arc('take', 12, 20, 0.6, 0.8),
      arc('find', 14, 24, 0.55, 0.9),
    ];
    const all = strokesOn(scene, cells);
    const founds: number[] = [];
    const lay = (these: EdgeStroke[], mask = cells) => {
      let many = 0;
      finish(
        all.lays(these, mask, (_, of) => {
          many = of;
        }),
      );
      founds.push(many);
      return laid(all, mask);
    };
    for (let k = 1; k <= strokes.length; k++) lay(strokes.slice(0, k));
    const whole = painted(scene, cells, strokes);
    expect(unlike(laid(all, cells), whole)).toBe(0);
    // One found for each that finds; none for an undo, a redo, or the same read again.
    expect(founds).toEqual([1, 0, 1, 0, 1]);
    const two = strokes.slice(0, 2);
    expect(unlike(lay(two), painted(scene, cells, two))).toBe(0);
    expect(unlike(lay(structuredClone(strokes)), whole)).toBe(0);
    expect(founds.slice(5)).toEqual([0, 0]);
    // The mask changed far from all but the last: that one alone.
    const other = new Uint8ClampedArray(cells);
    for (let y = 520; y < 560; y++) {
      other.fill(0, y * W + 330, y * W + 360);
    }
    const now = lay(strokes, other);
    expect(unlike(now, painted(scene, other, strokes))).toBe(0);
    expect(founds.at(-1)).toBeLessThan(3);
  });
});

describe('a refined edge on a photo cropped', () => {
  it('is what it was of the whole, away from the sides cut', () => {
    const scene = hair('pattern');
    const mask = new Uint8Array(inCells(hairAlpha(), W, H));
    const size = { width: W, height: H };
    const cut = { x: 131, y: 77, width: 837, height: 613 };
    const read = readerOf(scene);
    const settings = (short: number, left = 0, top = 0, of = size) => ({
      specks: 0,
      even: 4,
      radius: 17,
      contrast: 0,
      move: -2,
      strokes: [arc('find', 30, 20, 0.2, 0.8)].map((stroke) => ({
        ...stroke,
        size: (stroke.size * H) / short,
        points: stroke.points.map((value, i) =>
          i % 2 ? (value * H - top) / of.height : (value * W - left) / of.width,
        ),
      })),
    });
    const whole = finish(
      new EdgeWork(size, mask, new PixelBlocks(size, read)).refined(
        settings(H),
      ),
    );
    const part = new Uint8Array(cut.width * cut.height);
    for (let y = 0; y < cut.height; y++) {
      const row = (y + cut.y) * W + cut.x;
      part.set(mask.subarray(row, row + cut.width), y * cut.width);
    }
    const at = { x: cut.x, y: cut.y };
    const own = { width: cut.width, height: cut.height };
    const cropped = finish(
      new EdgeWork(
        own,
        part,
        new PixelBlocks(
          laidSize(own, at),
          onlyIn(
            (box) => read({ ...box, x: box.x + cut.x, y: box.y + cut.y }),
            { ...at, ...own },
          ),
        ),
        at,
      ).refined(settings(cut.height, cut.x, cut.y, cut)),
    );
    let most = 0;
    for (let y = 90; y < cut.height - 90; y++) {
      for (let x = 90; x < cut.width - 90; x++) {
        const by =
          cropped[y * cut.width + x] - whole[(y + cut.y) * W + x + cut.x];
        most = Math.max(most, Math.abs(by));
      }
    }
    expect(most).toBeLessThanOrEqual(1);
  });

  describe('gone on from', () => {
    const size = { width: W, height: H };
    const scene = hair(GROUNDS[0]);
    const mask = hairless();
    const all = [
      arc('find', 14, 6, 0.1, 0.4),
      arc('add', 5, -20, 0.2, 0.3),
      arc('find', 12, 8, 0.35, 0.7),
      arc('find', 10, 4, 0.72, 0.9),
    ];
    const settings = (strokes: EdgeStroke[], radius = 0) => ({
      specks: 0,
      even: 0,
      radius,
      contrast: 0,
      move: 0,
      strokes,
    });
    /** A work on the hair, and how many strokes were found on it so far. */
    const work = () => {
      const made = new EdgeWork(
        size,
        mask,
        new PixelBlocks(size, readerOf(scene)),
      );
      made.looksAt('hair', readerOf(scene));
      let found = 0;
      const refined = (strokes: EdgeStroke[], radius?: number) =>
        finish(
          made.refined(settings(strokes, radius), (_, of) => {
            found = Math.max(found, of);
          }),
        );
      const taken = () => {
        const now = found;
        found = 0;
        return now;
      };
      return { made, refined, taken };
    };
    const kept = (strokes: EdgeStroke[]) => {
      const first = work();
      first.refined(strokes);
      return {
        count: strokes.length,
        tiles: new Map(
          [...(first.made.painted ?? [])].map(([number, tile]) => [
            number,
            copied(tile),
          ]),
        ),
      };
    };

    it('finds none again, whatever value comes after them', () => {
      const whole = work();
      const again = work();
      again.made.goesOn(kept(all));
      for (const radius of [0, 6, 11]) {
        expect(again.refined(all, radius)).toEqual(whole.refined(all, radius));
      }
      expect(whole.taken()).toBe(3);
      expect(again.taken()).toBe(0);
    });

    it('finds the stroke added alone, and it undone and drawn anew', () => {
      const whole = work();
      const again = work();
      again.made.goesOn(kept(all.slice(0, 3)));
      expect(again.refined(all)).toEqual(whole.refined(all));
      expect(again.taken()).toBe(1);
      expect(again.refined(all.slice(0, 3))).toEqual(
        whole.refined(all.slice(0, 3)),
      );
      expect(again.taken()).toBe(0);
      const other = [...all.slice(0, 3), arc('find', 16, 2, 0.5, 0.8)];
      expect(again.refined(other)).toEqual(work().refined(other));
      expect(again.taken()).toBe(1);
    });

    it('is none of other strokes, nor of one taken from among them', () => {
      const other = work();
      other.made.goesOn(kept(all));
      const fewer = [all[0], all[2], all[3]];
      expect(other.refined(fewer)).toEqual(work().refined(fewer));
      const after = work();
      after.made.goesOn(kept(all));
      after.refined(all);
      expect(after.refined(fewer)).toEqual(work().refined(fewer));
    });
  });
});
