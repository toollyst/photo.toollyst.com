import { describe, expect, it } from 'vitest';

import type { Affine } from '../../src/core/place/affine';
import {
  type EdgeView,
  edgeOf,
  mappedMask,
  maskHolds,
  maskLevels,
  onScreen,
} from '../../src/selection/edge';

/** A mask, `value` (0–255) at each pixel. */
function mask(
  width: number,
  height: number,
  value: (x: number, y: number) => number,
) {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data[y * width + x] = value(x, y);
  }
  return maskLevels(data, width, height);
}

const box =
  (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) =>
    x >= x0 && x < x1 && y >= y0 && y < y1 ? 255 : 0;

const view = (more: Partial<EdgeView> & { scale: number }): EdgeView => ({
  width: 100,
  height: 80,
  left: 0,
  top: 0,
  scaleX: more.scale,
  scaleY: more.scale,
  line: 2,
  ...more,
});

/** The columns the line is on along a row, as [first, one past the last] runs. */
function runs(edge: Uint8Array, width: number, y: number) {
  const out: [number, number][] = [];
  for (let x = 0; x < width; x++) {
    if (!edge[y * width + x]) continue;
    const last = out.at(-1);
    if (last?.[1] === x) last[1] = x + 1;
    else out.push([x, x + 1]);
  }
  return out;
}

describe('a mask’s levels', () => {
  it('say when nothing is out, and when nothing is in', () => {
    const all = mask(5, 3, () => 255);
    expect([all.full, all.bounds !== null]).toEqual([true, true]);
    const but = mask(5, 3, (x, y) => (x === 4 && y === 2 ? 127 : 255));
    expect([but.full, but.bounds !== null]).toEqual([false, true]);
    const none = mask(5, 3, () => 0);
    expect([none.full, none.bounds]).toEqual([false, null]);
  });

  it('are told four pixels at once as they are one by one, with the boxes round what is in and out', () => {
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed;
    };
    for (const [width, height] of [
      [16, 9],
      [24, 5],
      [12, 1],
      [4, 13],
      [7, 6],
      [1, 5],
    ]) {
      // Few in, then few out, so the boxes are not the whole of it.
      for (const few of [0, 255]) {
        const data = Uint8Array.from({ length: width * height + 1 }, () =>
          random() % 17 ? few : [127, 128, 255 - few][random() % 3],
        );
        const pixels = data.slice(1);
        const one = maskLevels(pixels.slice(), width, height);
        // Not where a word begins, it is read byte by byte.
        const other = maskLevels(data.subarray(1), width, height);
        expect(one).toEqual({
          ...other,
          levels: other.levels.map((l) => l.slice()),
        });
        const boxOf = (is: (value: number) => boolean) => {
          const at = [...pixels].flatMap((v, p) =>
            is(v) ? [[p % width, Math.floor(p / width)]] : [],
          );
          if (!at.length) return null;
          const [xs, ys] = [at.map(([x]) => x), at.map(([, y]) => y)];
          const [x, y] = [Math.min(...xs), Math.min(...ys)];
          return {
            x,
            y,
            width: Math.max(...xs) - x + 1,
            height: Math.max(...ys) - y + 1,
          };
        };
        expect(one.bounds).toEqual(boxOf((v) => v >= 128));
        expect(one.outside).toEqual(boxOf((v) => v < 128));
      }
    }
  });

  it('say of every square whether some of it is in and some out, whatever the size', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed;
    };
    const [width, height] = [37, 22];
    const values = Array.from({ length: width * height }, () =>
      random() % 3 ? 0 : 200,
    );
    const { levels } = mask(width, height, (x, y) => values[y * width + x]);
    expect(levels.at(-1)).toHaveLength(1);
    for (const [k, level] of levels.entries()) {
      const wide = Math.ceil(width / 2 ** k);
      level.forEach((flags, i) => {
        const [cx, cy] = [i % wide, Math.floor(i / wide)];
        let is = 0;
        for (
          let y = cy * 2 ** k;
          y < Math.min(height, (cy + 1) * 2 ** k);
          y++
        ) {
          for (
            let x = cx * 2 ** k;
            x < Math.min(width, (cx + 1) * 2 ** k);
            x++
          ) {
            is |= values[y * width + x] >= 128 ? 1 : 2;
          }
        }
        expect(flags).toBe(is);
      });
    }
  });

  it('are in from half on, and give the box round that', () => {
    const soft = mask(20, 10, (x) => x * 13);
    expect(maskHolds(soft, 9, 0)).toBe(false);
    expect(maskHolds(soft, 10, 0)).toBe(true);
    expect(soft.bounds).toEqual({ x: 10, y: 0, width: 10, height: 10 });
    expect(maskHolds(soft, 25, 0)).toBe(false);
    expect(maskHolds(soft, -1, 0)).toBe(false);
    expect(mask(20, 10, () => 127).bounds).toBeNull();
    expect(mask(20, 10, box(3, 4, 4, 5)).bounds).toEqual({
      x: 3,
      y: 4,
      width: 1,
      height: 1,
    });
  });
});

describe('the line round a selection', () => {
  it('goes along the pixels’ corners zoomed in, as thick as it is asked', () => {
    const square = mask(50, 50, box(10, 5, 20, 12));
    for (const scale of [1, 2, 3.5, 8]) {
      for (const line of [2, 4]) {
        const edge = edgeOf(square, view({ scale, line, width: 200 }));
        const half = line / 2;
        const at = (x: number) => Math.round(x * scale);
        const y = Math.floor(8 * scale);
        expect(runs(edge, 200, y)).toEqual([
          [at(10) - half, at(10) + half],
          [at(20) - half, at(20) + half],
        ]);
      }
    }
  });

  it('is within a pixel of the screen of the mask’s edge zoomed out, and as thick', () => {
    const square = mask(3000, 2400, box(601, 307, 2003, 1999));
    for (const scale of [1 / 3, 0.0371, 0.21]) {
      const width = Math.ceil(3000 * scale);
      const height = Math.ceil(2400 * scale);
      const edge = edgeOf(square, view({ scale, width, height }));
      const lines = runs(edge, width, Math.floor(1000 * scale));
      expect(lines).toHaveLength(2);
      for (const [i, x] of [601, 2003].entries()) {
        const [a, b] = lines[i];
        expect(b - a).toBe(2);
        expect(Math.abs((a + b) / 2 - x * scale)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('shows a line one pixel thin on a photo many times the screen', () => {
    const row = mask(6000, 4000, box(1000, 2001, 5000, 2002));
    const scale = 0.2;
    const edge = edgeOf(row, view({ scale, width: 1200, height: 800 }));
    const columns = edge.reduce((count, value) => count + (value ? 1 : 0), 0);
    // Along all of it, as thick as the line of any selection.
    expect(columns).toBeGreaterThanOrEqual(2 * 800);
    expect(runs(edge, 1200, 400)[0][0]).toBeGreaterThanOrEqual(198);
  });

  it('is on the picture’s edge where all of it is selected', () => {
    const all = mask(40, 30, () => 255);
    const edge = edgeOf(all, view({ scale: 1, left: 5, top: 6 }));
    expect(runs(edge, 100, 20)).toEqual([
      [4, 6],
      [44, 46],
    ]);
    // None at all where nothing is, or everything on the screen is in.
    const inside = view({
      scale: 4,
      left: -20,
      top: -20,
      width: 60,
      height: 40,
    });
    expect(edgeOf(all, inside).some(Boolean)).toBe(false);
    expect(
      edgeOf(
        mask(40, 30, () => 0),
        view({ scale: 1 }),
      ).some(Boolean),
    ).toBe(false);
  });

  it('moves with the selection pushed, cut at the picture’s edge', () => {
    const square = mask(50, 40, box(30, 10, 45, 30));
    const pushed = edgeOf(square, view({ scale: 1, by: { x: 10, y: 0 } }));
    // Its right side is past the picture, whose edge is the line.
    expect(runs(pushed, 100, 20)).toEqual([
      [39, 41],
      [49, 51],
    ]);
    const back = edgeOf(square, view({ scale: 1, by: { x: -5, y: 3 } }));
    expect(runs(back, 100, 20)).toEqual([
      [24, 26],
      [39, 41],
    ]);
    const small = edgeOf(square, view({ scale: 0.25, by: { x: 4, y: 0 } }));
    expect(runs(small, 100, 5)).toHaveLength(2);
  });
});

describe('the line round a selection moved and turned since', () => {
  const line = (of: ReturnType<typeof mask>, at: EdgeView) =>
    at.map ? edgeOf(mappedMask(of, at), onScreen(at)) : edgeOf(of, at);

  it('moved by whole pixels is that of the mask pushed as far', () => {
    const some = mask(60, 50, box(20, 10, 45, 30));
    for (const scale of [1, 2]) {
      const by = { x: 7, y: -4 };
      const map: Affine = [1, 0, 0, 1, by.x, by.y];
      expect(line(some, view({ scale, map }))).toEqual(
        line(some, view({ scale, by })),
      );
    }
  });

  it('turned by a quarter is that of the mask turned, and off the picture there is none', () => {
    const some = mask(60, 50, box(20, 10, 45, 30));
    // x, y goes to 50 − y, x: what was on row 10 to 30 is in column 20 to 40.
    const map: Affine = [0, 1, -1, 0, 50, 0];
    expect(line(some, view({ scale: 1, map }))).toEqual(
      line(mask(50, 60, box(20, 20, 40, 45)), view({ scale: 1 })),
    );
    const gone: Affine = [1, 0, 0, 1, 500, 0];
    expect(line(some, view({ scale: 1, map: gone })).some(Boolean)).toBe(false);
  });
});
