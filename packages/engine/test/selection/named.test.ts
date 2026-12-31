import { describe, expect, it } from 'vitest';

import type { Rect } from '../../src/core/types';
import { colorAsked, isOfColor } from '../../src/selection/named/color';
import {
  overlap,
  type SeenThings,
  seenThings,
  thingsNamed,
  toLengthOne,
} from '../../src/selection/named/found';
import { inEnglish } from '../../src/selection/named/korean';
import { wordPieces } from '../../src/selection/named/tokens';
import { objectView, objectViews } from '../../src/selection/objects';

/* Things found by their name (docs/build/items/A-05.md). */

describe('words as the model takes them', () => {
  // The first bytes of its vocabulary: "a" is 64 in it, "a" at a word's end 320.
  const pieces = wordPieces(
    ['#version', 'c a', 'ca t</w>', 'ê ³', 'ê³ ł</w>', ''].join('\n'),
  );
  const START = 512 + 4;

  it('are bytes, merged as its list has them, a word’s end told apart', () => {
    expect(pieces.of('cat', 64)).toEqual([START, 513, START + 1]);
    // What isn't in the list stays as it is.
    expect(pieces.of('ca', 64)).toEqual([START, 66, 320, START + 1]);
    expect(pieces.of('Cat  CAT', 64)).toEqual([START, 513, 513, START + 1]);
  });

  it('are the bytes of any language', () => {
    // 고 is ea b3 a0.
    expect(pieces.of('고', 64)).toEqual([START, 515, START + 1]);
    expect(pieces.of('고'.normalize('NFD'), 64)).toEqual(pieces.of('고', 64));
  });

  it('are cut where the model takes no more, its end kept', () => {
    const ids = pieces.of('cat '.repeat(50), 8);
    expect(ids).toHaveLength(8);
    expect(ids.at(-1)).toBe(START + 1);
  });
});

describe('Korean names, in English', () => {
  it.each([
    ['고양이', 'cat'],
    ['고양이들', 'cat'],
    ['우산을', 'umbrella'],
    ['빨간 우산', 'red umbrella'],
    ['노란색 큰 버스', 'yellow big bus'],
    ['나무의자', 'wooden chair'],
    ['유리컵', 'glass cup'],
    ['여행가방', 'suitcase'],
    ['TV', null],
    ['모자 쓴 사람', 'person wearing hat'],
    ['자전거 탄 아이', 'child riding bicycle'],
    ['우산을 들고 있는 여자', 'woman holding umbrella'],
    // Whole names first: neither a "small man" nor a "wooden leaf".
    ['나뭇잎', 'leaf'],
    ['나무', 'tree'],
    // Not all of it known: asked as it is.
    ['수상한 물건', null],
    ['red umbrella', null],
  ])('%s: %s', (korean, english) => {
    expect(inEnglish(korean)).toBe(english);
  });

  it('are each the name of one thing', async () => {
    const source = (await import(
      '../../src/selection/named/korean?raw' as string
    )) as {
      default: string;
    };
    const list = source.default.split('const NAMES = `')[1].split('`;')[0];
    const names = list
      .trim()
      .split('\n')
      .flatMap((line) => {
        const at = line.search(/ [\uAC00-\uD7A3]/);
        expect(at, line).toBeGreaterThan(0);
        return line.slice(at + 1).split(',');
      });
    const twice = names.filter((name, i) => names.indexOf(name) !== i);
    expect(twice).toEqual([]);
    for (const name of names) expect(name).toBe(name.trim());
  });
});

/** Two numbers a look: a cup is [1, 0], a plate [0, 1]. */
const seen = (
  all: { box: number[]; like: number[]; shift?: number }[],
): SeenThings => ({
  count: all.length,
  numbers: 2,
  boxes: Float32Array.from(all.flatMap(({ box }) => box)),
  looks: toLengthOne(Float32Array.from(all.flatMap(({ like }) => like)), 2),
  shift: Float32Array.from(all, ({ shift = -0.5 }) => shift),
  scale: Float32Array.from(all, () => 10),
});
const CUP = Float32Array.of(1, 0);
const PLATE = Float32Array.of(0, 1);

describe('the things of a name', () => {
  const table = seen([
    { box: [0.1, 0.1, 0.2, 0.2], like: [1, 0.1] },
    // The same cup again, less sure.
    { box: [0.11, 0.1, 0.2, 0.2], like: [1, 0.5] },
    { box: [0.6, 0.6, 0.1, 0.1], like: [1, 0.3] },
    { box: [0.4, 0.7, 0.3, 0.2], like: [0.1, 1] },
  ]);

  it('are each found once, the surest first', () => {
    const cups = thingsNamed(table, CUP);
    expect(cups.map(({ box }) => box.x.toFixed(1))).toEqual(['0.1', '0.6']);
    expect(cups[0].sure).toBeGreaterThan(cups[1].sure);
    expect(thingsNamed(table, PLATE)).toHaveLength(1);
  });

  it('are none where nothing is like it enough', () => {
    expect(
      thingsNamed(seen([{ box: [0, 0, 1, 1], like: [0.2, 1] }]), CUP),
    ).toEqual([]);
    expect(thingsNamed(seen([]), CUP)).toEqual([]);
  });

  it('are those about as sure as the surest, when that one is very sure', () => {
    const one = seen([
      { box: [0.1, 0.1, 0.2, 0.2], like: [1, 0], shift: 0 },
      // Sure enough alone, not beside that one.
      { box: [0.6, 0.6, 0.1, 0.1], like: [1, 0.6], shift: -0.95 },
    ]);
    expect(thingsNamed(one, CUP)).toHaveLength(1);
  });

  it('are each of a heap, not the heap; two in one box are left as they are', () => {
    const each = [0.1, 0.3, 0.5].map((x) => ({
      box: [x, 0.4, 0.15, 0.15],
      like: [1, 0],
    }));
    const heap = { box: [0.05, 0.35, 0.65, 0.25], like: [1, 0] };
    expect(thingsNamed(seen([heap, ...each]), CUP)).toHaveLength(3);
    expect(thingsNamed(seen([heap, ...each.slice(1)]), CUP)).toHaveLength(3);
  });

  it('are on the picture, not the square the model was shown', () => {
    // Twice as wide as tall: the square's lower half is none of it.
    const found = seenThings(
      {
        boxes: Float32Array.of(0.5, 0.25, 0.2, 0.2, 0.5, 0.9, 0.1, 0.1),
        looks: Float32Array.of(3, 4, 0, 2),
        shift: Float32Array.of(-1, -2),
        scale: Float32Array.of(5, 6),
        thing: Float32Array.of(1, 2),
      },
      { width: 800, height: 400 },
    );
    expect(
      [...found.boxes.subarray(0, 4)].map((v) => Math.round(v * 100)),
    ).toEqual([40, 30, 20, 40]);
    expect(
      [...found.looks.subarray(0, 2)].map((v) => Math.round(v * 10)),
    ).toEqual([6, 8]);
    expect([...found.shift]).toEqual([-1, -2]);
  });

  it('are kept of the likeliest places alone', () => {
    const count = 10;
    const found = seenThings(
      {
        boxes: new Float32Array(count * 4).fill(0.5),
        looks: new Float32Array(count * 2).fill(1),
        shift: Float32Array.from({ length: count }, (_, i) => i),
        scale: new Float32Array(count),
        thing: Float32Array.from({ length: count }, (_, i) => i % 5),
      },
      { width: 10, height: 10 },
      4,
    );
    expect([...found.shift]).toEqual([3, 4, 8, 9]);
  });
});

it('how much two boxes have in common', () => {
  const box = { x: 0, y: 0, width: 0.5, height: 0.5 };
  expect(overlap(box, box)).toBe(1);
  expect(overlap(box, { ...box, x: 0.5 })).toBe(0);
  expect(overlap(box, { ...box, x: 0.25 })).toBeCloseTo(1 / 3);
});

describe('where many things are looked at', () => {
  const size = { width: 6000, height: 4000 };
  const at = (x: number, y: number, side = 300) => ({
    x: x / size.width,
    y: y / size.height,
    width: side / size.width,
    height: side / size.height,
  });
  const across = (view: Rect) => view.width * size.width;
  const holds = (view: Rect, box: Rect) =>
    box.x >= view.x - 1e-9 &&
    box.y >= view.y - 1e-9 &&
    box.x + box.width <= view.x + view.width + 1e-9 &&
    box.y + box.height <= view.y + view.height + 1e-9;

  it('alone, as a thing in a box is', () => {
    const box = at(1000, 1000);
    expect(objectViews([box], size)).toEqual([objectView(box, size)]);
    expect(objectViews([], size)).toEqual([]);
  });

  it('those near one another together, each in it and no more than twice as small as alone', () => {
    // A tray of twenty, and one far off.
    const boxes = Array.from({ length: 20 }, (_, i) =>
      at(1000 + (i % 5) * 320, 1000 + Math.floor(i / 5) * 320),
    ).concat(at(5500, 3500));
    const views = objectViews(boxes, size);
    expect(views).toHaveLength(21);
    const looks = new Set(views.map((view) => JSON.stringify(view)));
    expect(looks.size).toBeLessThanOrEqual(10);
    views.forEach((view, i) => {
      expect(holds(view, boxes[i])).toBe(true);
      expect(across(view)).toBeLessThanOrEqual(
        2 * across(objectView(boxes[i], size)) + 1e-6,
      );
    });
    expect(views[20]).toEqual(objectView(boxes[20], size));
  });

  it('a small thing on a large one has a look of its own', () => {
    const [large, small] = objectViews(
      [at(500, 500, 3000), at(1500, 1500, 60)],
      size,
    );
    expect(across(small)).toBeLessThan(200);
    expect(across(large)).toBeGreaterThan(3000);
  });
});

describe('the color a thing is asked for in', () => {
  it('is the first word, with a thing after it', () => {
    expect(colorAsked('red umbrella')).toBe('red');
    expect(colorAsked('The grey car')).toBe('gray');
    expect(colorAsked(inEnglish('파란 의자') ?? '')).toBe('blue');
    expect(colorAsked('orange')).toBeNull();
    expect(colorAsked('person wearing a red hat')).toBeNull();
    expect(colorAsked('')).toBeNull();
  });

  it('is told by what is inside its edge alone, enough of it', () => {
    const pixels = (...colors: [number, number, number][]) =>
      Uint8ClampedArray.from(colors.flatMap((rgb) => [...rgb, 255]));
    const [red, navy, white, shade]: [number, number, number][] = [
      [200, 40, 40],
      [30, 40, 110],
      [235, 235, 240],
      [120, 122, 125],
    ];
    const four = [1, 1, 1, 1];
    expect(isOfColor('red', pixels(red, red, white, white), four)).toBe(true);
    expect(isOfColor('blue', pixels(red, red, white, white), four)).toBe(false);
    expect(isOfColor('blue', pixels(navy, navy, navy, red), four)).toBe(true);
    // White in the shade is gray too.
    expect(isOfColor('white', pixels(white, white, shade, shade), four)).toBe(
      true,
    );
    expect(isOfColor('gray', pixels(white, white, shade, shade), four)).toBe(
      true,
    );
    // What is behind it says nothing.
    expect(
      isOfColor('red', pixels(red, white, white, red), [0, 1, 1, 0.5]),
    ).toBe(false);
    expect(isOfColor('red', pixels(red), [0])).toBeNull();
  });
});
