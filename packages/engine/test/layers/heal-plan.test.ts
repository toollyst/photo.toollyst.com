import { describe, expect, it } from 'vitest';
import type { Stroke } from '../../src/core/types';
import {
  brushPages,
  readTogether,
  type Turn,
} from '../../src/layers/heal/plan';
import { areaRound, EDGE } from '../../src/layers/heal/reach';
import { boxesBytes } from '../../src/render/gpu/picture';
import { clipBox, type PixelBox } from '../../src/retouch/pixels';
import { SpotSearch } from '../../src/retouch/spot';
import { brushPixels, strokeBounds } from '../../src/retouch/strokes';

/*
 * What the healing brush puts up on the GPU and reads off it at once
 * (`layers/heal/plan.ts`): brushes on pages none of which wastes room, and
 * spots read together that don't wait for one another. The numbers are a
 * 24 MP photo's, as `gpu.ts` works them out.
 */

/** What a page, and what is read together, holds at most: a tenth of 24 MP. */
const BYTES = 38_400_000;
const PHOTO = { width: 6000, height: 4000 };

const randomOf = (seed: number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return (state >>> 8) / 2 ** 24;
  };
};

const spot = (size: number, ...points: number[]): Stroke => ({
  erase: false,
  size,
  soft: 30,
  points,
});

function turnOf(stroke: Stroke, { width, height } = PHOTO): Turn {
  const box = clipBox(
    strokeBounds(stroke, width, height, EDGE),
    width,
    height,
  ) as PixelBox;
  const brush = brushPixels(stroke, width, height);
  return { box, around: areaRound(box, brush, width, height) };
}

const bytesOf = (around: PixelBox) => boxesBytes([around]);

/** How many times the GPU is read for `turns`, each read held to what it may be. */
function readsOf(turns: Turn[], bytes = BYTES) {
  const read = new Set<number>();
  let reads = 0;
  turns.forEach((_, i) => {
    if (read.has(i)) return;
    reads++;
    const together = readTogether(turns, i, bytes, bytesOf);
    expect(together[0]).toBe(i);
    let held = 0;
    for (const j of together) {
      expect(read.has(j)).toBe(false);
      read.add(j);
      held += bytesOf(turns[j].around as PixelBox);
    }
    if (together.length > 1) expect(held).toBeLessThanOrEqual(bytes);
  });
  expect(read.size).toBe(turns.length);
  return reads;
}

/** A hundred spots `size` % of the shorter side wide, over a face a quarter of the photo wide. */
function face(seed: number, size = 1) {
  const random = randomOf(seed);
  return Array.from({ length: 100 }, () =>
    turnOf(
      spot(size, 0.5 + (random() - 0.5) * 0.25, 0.5 + (random() - 0.5) * 0.45),
    ),
  );
}

const grid = Array.from({ length: 100 }, (_, k) =>
  turnOf(spot(1, ((k % 10) + 0.5) / 10, (Math.floor(k / 10) + 0.5) / 10)),
);

const boxesOf = (turns: Turn[]) => turns.map(({ box }) => box);

/** Pages hold every brush once, in order, inside, over no other, and none has more than half as much again empty. */
function holdPages(boxes: PixelBox[], bytes = BYTES) {
  const pages = brushPages(boxes, bytes);
  let next = 0;
  for (const { from, to, width, height, at } of pages) {
    expect(from).toBe(next);
    expect(to).toBeGreaterThan(from);
    next = to;
    const on = boxes.slice(from, to).map((box, i) => ({
      ...at[i],
      width: box.width,
      height: box.height,
    }));
    const pixels = on.reduce((sum, box) => sum + box.width * box.height, 0);
    expect(width * height).toBeLessThanOrEqual(1.5 * pixels);
    if (on.length > 1) expect(width * height * 16).toBeLessThanOrEqual(bytes);
    let over = 0;
    on.forEach((a, i) => {
      if (a.x < 0 || a.y < 0) over++;
      if (a.x + a.width > width || a.y + a.height > height) over++;
      for (const b of on.slice(0, i)) {
        const apart =
          a.x >= b.x + b.width ||
          b.x >= a.x + a.width ||
          a.y >= b.y + b.height ||
          b.y >= a.y + a.height;
        if (!apart) over++;
      }
    });
    expect(over).toBe(0);
  }
  expect(next).toBe(boxes.length);
  return pages;
}

describe('brushes on pages', () => {
  it('has a face’s spots, and the bench’s, on one', () => {
    expect(holdPages(boxesOf(grid))).toHaveLength(1);
    expect(holdPages(boxesOf(face(1)))).toHaveLength(1);
  });

  it('has a wire across the photo alone, and the dots round it together', () => {
    const dots = boxesOf(face(2)).slice(0, 9);
    for (const wire of [
      spot(1, 0.02, 0.5, 0.98, 0.5),
      spot(1, 0.5, 0.02, 0.5, 0.98),
      spot(1, 0.02, 0.02, 0.98, 0.98),
    ]) {
      const pages = holdPages([...dots, turnOf(wire).box, ...dots]);
      expect(pages.map(({ from, to }) => to - from)).toEqual([9, 1, 9]);
    }
  });

  it('has room for strokes of every size and length, whatever comes', () => {
    const random = randomOf(7);
    for (let turn = 0; turn < 300; turn++) {
      const boxes = Array.from(
        { length: 1 + Math.floor(random() * 60) },
        () => {
          const [x, y, long] = [random(), random(), random() ** 3];
          const size = 0.3 * 20 ** random();
          return turnOf(
            random() < 0.5
              ? spot(size, x, y)
              : spot(
                  size,
                  x,
                  y,
                  x + (random() - 0.5) * long,
                  y + (random() - 0.5) * long,
                ),
          );
        },
      );
      holdPages(boxesOf(boxes));
      holdPages(boxesOf(boxes), 200_000);
    }
  });

  it('is worked out at once for ten thousand dots', () => {
    const random = randomOf(5);
    const boxes = Array.from(
      { length: 10_000 },
      () => turnOf(spot(0.1 + random() * 0.1, random(), random())).box,
    );
    const from = performance.now();
    const pages = brushPages(boxes, BYTES);
    expect(performance.now() - from).toBeLessThan(1000);
    expect(pages.length).toBeLessThan(5);
  });

  it('is not made for two or three', () => {
    for (const [count, pages] of [
      [2, 2],
      [3, 3],
      [4, 1],
    ]) {
      expect(holdPages(boxesOf(grid.slice(0, count)))).toHaveLength(pages);
    }
  });

  it('is each brush alone where a page holds no more', () => {
    expect(holdPages(boxesOf(grid), 1)).toHaveLength(100);
    expect(brushPages([], BYTES)).toEqual([]);
  });
});

describe('spots read together', () => {
  it('are the bench’s hundred in a few reads, and a face’s in under thirty with the page’s', () => {
    expect(readsOf(grid)).toBeLessThan(10);
    for (let seed = 1; seed <= 6; seed++) {
      expect(readsOf(face(seed)) + 1).toBeLessThan(30);
    }
  });

  it('never read what a stroke before them is still to paint', () => {
    const turns = [
      turnOf(spot(1, 0.2, 0.2)),
      turnOf(spot(1, 0.6, 0.6)),
      // Within reach of the first.
      turnOf(spot(1, 0.21, 0.2)),
      turnOf(spot(1, 0.8, 0.8)),
    ];
    expect(readTogether(turns, 0, BYTES, bytesOf)).toEqual([0, 1]);
    expect(readTogether(turns, 2, BYTES, bytesOf)).toEqual([2, 3]);
    // Nor what one that reads nothing ahead paints (taken back, or copied from a place given).
    const taken = [turns[0], { ...turns[1], around: null }, turns[3]];
    expect(readTogether(taken, 0, BYTES, bytesOf)).toEqual([0, 2]);
    const over = [...taken.slice(0, 2), turnOf(spot(1, 0.61, 0.6))];
    expect(readTogether(over, 0, BYTES, bytesOf)).toEqual([0]);
  });

  it('are one at a time where no more is to be held', () => {
    expect(readsOf(grid, 1)).toBe(100);
  });
});

describe('what a stroke reads of a 24 MP photo', () => {
  /** The brush's own shape, without its soft edge. */
  const holeOf = (stroke: Stroke, box: PixelBox) => {
    const [x1, y1, x2 = x1, y2 = y1] = stroke.points.map(
      (v, i) => v * (i % 2 ? PHOTO.height : PHOTO.width),
    );
    const radius = brushPixels(stroke, PHOTO.width, PHOTO.height) / 2;
    const [dx, dy] = [x2 - x1, y2 - y1];
    const long = dx * dx + dy * dy || 1;
    const hole = new Uint8Array(box.width * box.height);
    for (let y = 0; y < box.height; y++) {
      for (let x = 0; x < box.width; x++) {
        const [px, py] = [x + box.x - x1, y + box.y - y1];
        const at = Math.min(1, Math.max(0, (px * dx + py * dy) / long));
        const [ax, ay] = [px - at * dx, py - at * dy];
        if (ax * ax + ay * ay < radius * radius) hole[y * box.width + x] = 1;
      }
    }
    return hole;
  };

  it.each([
    ['a dot 1 %', spot(1, 0.5, 0.5)],
    ['a dot 3 %', spot(3, 0.5, 0.5)],
    ['a dot 6 %', spot(6, 0.5, 0.5)],
    ['a dot 20 %', spot(20, 0.5, 0.5)],
    ['a dot 40 %, by the edge', spot(40, 0.1, 0.5)],
    ['a wire level', spot(1, 0.05, 0.5, 0.95, 0.5)],
    ['a wire from corner to corner', spot(1, 0.05, 0.05, 0.95, 0.95)],
    ['a short line', spot(1, 0.5, 0.5, 0.57, 0.5)],
  ])('is under a tenth of it: %s', (_, stroke) => {
    const { box, around } = turnOf(stroke);
    if (!around) throw new Error('nothing round it');
    const search = SpotSearch.of(
      {
        box: { ...box, x: box.x - around.x, y: box.y - around.y },
        values: holeOf(stroke, box),
      },
      around.width,
      around.height,
      brushPixels(stroke, PHOTO.width, PHOTO.height),
    );
    if (!search) throw new Error('no spot');
    const whole = bytesOf(around);
    expect(Math.min(whole, search.mostRead * 16)).toBeLessThanOrEqual(BYTES);
  });
});
