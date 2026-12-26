import { describe, expect, it } from 'vitest';

import { cutsAlong, longPieces } from '../../src/retouch/long-pieces';
import { holeRegions } from '../../src/retouch/regions';

/*
 * A wire across a photo is filled piece by piece, each from a square round
 * it alone; a person, or anything as thick, stays whole.
 */

const [WIDTH, HEIGHT] = [3000, 2000];
/** A piece: 12 % of the shorter side. */
const PIECE = 240;

type Point = [x: number, y: number];

/** A hole of lines `wide` px wide. */
function lines(paths: Point[][], wide: number) {
  const hole = new Uint8Array(WIDTH * HEIGHT);
  for (const path of paths) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [[x0, y0], [x1, y1]] = [path[i], path[i + 1]];
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / steps - wide / 2);
        const y = Math.round(y0 + ((y1 - y0) * s) / steps - wide / 2);
        for (let dy = 0; dy < wide; dy++) {
          const row = Math.min(HEIGHT - 1, Math.max(0, y + dy)) * WIDTH;
          for (let dx = 0; dx < wide; dx++) {
            hole[row + Math.min(WIDTH - 1, Math.max(0, x + dx))] = 1;
          }
        }
      }
    }
  }
  return hole;
}

function box(hole: Uint8Array, x: number, y: number, w: number, h: number) {
  for (let row = y; row < y + h; row++) {
    hole.fill(1, row * WIDTH + x, row * WIDTH + x + w);
  }
  return hole;
}

const cut = (hole: Uint8Array) =>
  longPieces(holeRegions(hole, WIDTH, HEIGHT), WIDTH, HEIGHT);

/** Every pixel of the hole is in one piece, in the box of that piece, and none else is in any. */
function expectWhole(hole: Uint8Array, pieces: ReturnType<typeof cut>) {
  if (!pieces) throw new Error('not cut');
  let wrong = 0;
  const counts = pieces.boxes.map(() => 0);
  for (let i = 0; i < hole.length; i++) {
    const label = pieces.labels[i];
    if (!label !== !hole[i]) wrong++;
    if (!label) continue;
    counts[label - 1]++;
    const at = pieces.boxes[label - 1];
    const x = i % WIDTH;
    const y = (i - x) / WIDTH;
    if (x < at.x || y < at.y || x >= at.x + at.width || y >= at.y + at.height) {
      wrong++;
    }
  }
  expect(wrong).toBe(0);
  expect(Math.min(...counts)).toBeGreaterThan(0);
}

describe('longPieces', () => {
  it('cuts a wire across the photo in pieces about as long', () => {
    const hole = lines(
      [
        [
          [0, 300],
          [2999, 900],
        ],
      ],
      20,
    );
    const pieces = cut(hole);
    expectWhole(hole, pieces);
    const { boxes, last } = pieces as NonNullable<typeof pieces>;
    expect(boxes.length).toBeGreaterThanOrEqual(10);
    expect(boxes.length).toBeLessThanOrEqual(14);
    for (const each of boxes) {
      expect(Math.max(each.width, each.height)).toBeLessThanOrEqual(
        1.5 * PIECE,
      );
    }
    // From one end to the other, all of one thing.
    expect(boxes.map(({ x }) => x)).toEqual(
      boxes.map(({ x }) => x).sort((a, b) => a - b),
    );
    expect(new Set(last)).toEqual(new Set([boxes.length]));
  });

  it('cuts one that turns, and its two arms apart', () => {
    const hole = lines(
      [
        [
          [200, 100],
          [200, 1900],
          [2800, 1900],
          [2800, 100],
        ],
      ],
      16,
    );
    const pieces = cut(hole);
    expectWhole(hole, pieces);
    for (const each of pieces?.boxes ?? []) {
      expect(Math.max(each.width, each.height)).toBeLessThanOrEqual(
        1.5 * PIECE,
      );
    }
  });

  it('leaves a person whole, and what is short, and so small it is seen as it is', () => {
    expect(cut(box(new Uint8Array(WIDTH * HEIGHT), 900, 200, 500, 1700))).toBe(
      null,
    );
    expect(
      cut(
        lines(
          [
            [
              [500, 500],
              [800, 560],
            ],
          ],
          12,
        ),
      ),
    ).toBe(null);
    const small = new Uint8Array(600 * 400);
    small.fill(1, 200 * 600 + 150, 200 * 600 + 450);
    expect(longPieces(holeRegions(small, 600, 400), 600, 400)).toBe(null);
  });

  it('cuts the pole a person holds, not the person', () => {
    const hole = box(
      lines(
        [
          [
            [100, 1000],
            [2900, 1000],
          ],
        ],
        14,
      ),
      1300,
      500,
      420,
      1200,
    );
    const pieces = cut(hole);
    expectWhole(hole, pieces);
    const inside = new Set<number>();
    for (let x = 1300; x < 1720; x++) {
      inside.add(pieces?.labels[700 * WIDTH + x] ?? 0);
    }
    expect(inside.size).toBe(1);
  });

  it('tells which are not filled yet by the thing they are of', () => {
    const hole = lines(
      [
        [
          [0, 200],
          [2999, 200],
        ],
        [
          [100, 1800],
          [1500, 1800],
        ],
      ],
      12,
    );
    const pieces = cut(hole);
    expectWhole(hole, pieces);
    const { boxes, last } = pieces as NonNullable<typeof pieces>;
    const first = boxes.filter(({ y }) => y < 1000).length;
    expect(last.slice(0, first)).toEqual(Array(first).fill(first));
    expect(last.slice(first)).toEqual(
      Array(boxes.length - first).fill(boxes.length),
    );
  });

  it('cuts a net in no more than some, and specks all over in none', () => {
    const net: Point[][] = [];
    for (let x = 50; x < WIDTH; x += 300)
      net.push([
        [x, 0],
        [x, 1999],
      ]);
    for (let y = 50; y < HEIGHT; y += 300)
      net.push([
        [0, y],
        [2999, y],
      ]);
    const hole = lines(net, 8);
    const pieces = cut(hole);
    if (pieces) {
      expectWhole(hole, pieces);
      expect(pieces.boxes.length).toBeLessThanOrEqual(33);
    }
    const specks = new Uint8Array(WIDTH * HEIGHT);
    for (let i = 0; i < 200; i++) {
      box(specks, (i * 733) % 2990, (i * 311) % 1990, 4, 4);
    }
    expect(cut(specks)).toBe(null);
  });
});

describe('cutsAlong', () => {
  it('cuts where it is thinnest near', () => {
    const across = Array.from({ length: 1000 }, (_, i) =>
      i % 100 === 30 ? 2 : 10,
    );
    expect(cutsAlong(across, 200)).toEqual([230, 430, 630, 830]);
  });
});
