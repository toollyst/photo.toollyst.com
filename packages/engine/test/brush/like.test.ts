import { describe, expect, it } from 'vitest';

import { LikeLive, likeReach } from '../../src/brush/like';
import { LiveStroke } from '../../src/brush/live';
import { paintedStroke } from '../../src/brush/paint';
import { autoMaskWeights } from '../../src/core/area/auto-mask';
import type { Stroke } from '../../src/core/types';

const WIDTH = 240;
const HEIGHT = 160;

/** Sky over ground, the line between them wavy, and a darker band down the sky. */
function picture() {
  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const sky = y < 80 + 12 * Math.sin(x / 11);
      const [r, g, b] = sky
        ? x % 90 < 20
          ? [70, 120, 190]
          : [100, 150, 210]
        : [120, 110 + (x % 7) * 4, 60];
      data.set([r, g, b, 255], (y * WIDTH + x) * 4);
    }
  }
  return { width: WIDTH, height: HEIGHT, data };
}

const way = Array.from({ length: 40 }, (_, i) => [
  0.1 + 0.02 * i,
  0.45 + 0.12 * Math.sin(i / 4),
]);

const strokeOf = (count: number, more: Partial<Stroke>): Stroke => ({
  erase: false,
  size: 22,
  color: '#c04020',
  points: way.slice(0, count).flat(),
  brush: { hardness: 40 },
  autoMask: 25,
  ...more,
});

/** All of it at once, as the photo is drawn with it. */
function whole(stroke: Stroke): Float32Array {
  const out = new Float32Array(WIDTH * HEIGHT * 4);
  const painted = paintedStroke(stroke, WIDTH, HEIGHT, 1);
  if (!painted) return out;
  const weights = autoMaskWeights(
    picture(),
    painted,
    stroke.points.map((n, i) => n * (i % 2 ? HEIGHT : WIDTH)),
    likeReach(stroke, HEIGHT),
    stroke.autoMask,
    stroke.sampleOnce,
    stroke.contiguous,
  );
  for (let j = 0; j < painted.height; j++) {
    for (let i = 0; i < painted.width; i++) {
      const k = j * painted.width + i;
      const at = ((painted.y + j) * WIDTH + painted.x + i) * 4;
      for (let c = 0; c < 4; c++) {
        out[at + c] = painted.data[k * 4 + c] * weights[k];
      }
    }
  }
  return out;
}

describe('a stroke that reaches only like colors, while it is drawn', () => {
  it.each<[string, Partial<Stroke>]>([
    ['as it goes', {}],
    ['from where it began', { sampleOnce: true }],
    ['only what joins it', { contiguous: true, autoMask: 12 }],
    ['strayed', { brush: { scatter: 150, spacing: 40 } }],
  ])('comes to what all of it at once is: %s', (_, more) => {
    const within = { x: 0, y: 0, width: WIDTH, height: HEIGHT };
    const live = new LikeLive(
      new LiveStroke(WIDTH, HEIGHT, 1, within),
      WIDTH,
      HEIGHT,
      within,
      picture().data,
    );
    const shown = new Float32Array(WIDTH * HEIGHT * 4);
    for (const count of [1, 2, 3, 5, 9, 14, 22, 31, 40]) {
      const stroke = strokeOf(count, more);
      const piece = live.next(stroke);
      for (let j = 0; piece && j < piece.height; j++) {
        shown.set(
          piece.data.subarray(j * piece.width * 4, (j + 1) * piece.width * 4),
          ((piece.y + j) * WIDTH + piece.x) * 4,
        );
      }
      const all = whole(stroke);
      let [most, some] = [0, 0];
      for (let i = 0; i < all.length; i++) {
        most = Math.max(most, Math.abs(all[i] - shown[i]));
        some = Math.max(some, all[i]);
      }
      expect(some).toBeGreaterThan(0.5);
      expect(most, `${count} points`).toBeLessThan(1e-4);
    }
  });

  it('is told in what is seen of the photo alone', () => {
    const within = { x: 60, y: 30, width: 100, height: 90 };
    const all = picture().data;
    const under = new Uint8ClampedArray(within.width * within.height * 4);
    for (let y = 0; y < within.height; y++) {
      const at = ((within.y + y) * WIDTH + within.x) * 4;
      under.set(all.subarray(at, at + within.width * 4), y * within.width * 4);
    }
    const live = new LikeLive(
      new LiveStroke(WIDTH, HEIGHT, 1, within),
      WIDTH,
      HEIGHT,
      within,
      under,
    );
    const stroke = strokeOf(40, {});
    const piece = live.next(stroke);
    const expected = whole(stroke);
    const at = (x: number, y: number) => {
      if (!piece) return -1;
      return piece.data[((y - piece.y) * piece.width + x - piece.x) * 4 + 3];
    };
    // Well inside, where nothing past what is seen has a say.
    for (const [x, y] of [
      [110, 60],
      [110, 95],
      [120, 75],
    ]) {
      expect(at(x, y)).toBeCloseTo(expected[(y * WIDTH + x) * 4 + 3], 4);
    }
  });
});
