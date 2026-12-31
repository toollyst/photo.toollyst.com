import { describe, expect, it } from 'vitest';

import { newAreaShape, normalizeAreaShape } from '../../src/core/area/area';
import type { Rect } from '../../src/core/types';
import {
  colorAt,
  colorMask,
  selectColor,
} from '../../src/render/mask/select-color';
import { answerOf, objectAnswers } from '../../src/selection/objects';
import { personIn } from '../../src/selection/people';

/*
 * What a shape found in the picture keeps of it, so a crop leaves it what it
 * was: the answer and the box of a thing pressed on, one person's box, the
 * color picked. And the three answers a point has.
 */

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

describe('the shapes', () => {
  it('take a thing by one point: which answer, and the box it was found in', () => {
    const shape = {
      kind: 'object',
      at: { x: 0.3, y: 0.4 },
      take: 'whole',
      rect: { x: 0.1, y: 0.2, width: 0.5, height: 0.5 },
    };
    expect(normalizeAreaShape(shape)).toEqual(shape);
    expect(newAreaShape(shape)).toEqual(shape);
    // Cropped past, the point and the box stay where they are.
    const past = { ...shape, at: { x: -0.4, y: 1.7 } };
    expect(normalizeAreaShape(past)).toEqual(past);
    // One made new is on the picture.
    expect(newAreaShape(past)).toMatchObject({ at: { x: 0, y: 1 } });
    // Not looked for yet: a point alone, its box there and as good as flat.
    const alone = normalizeAreaShape({
      kind: 'object',
      at: { x: 0.3, y: 0.4 },
    });
    expect(alone).toMatchObject({ rect: { x: 0.3, y: 0.4 } });
    expect(alone).not.toHaveProperty('take');
    // Neither a word it isn't, nor half a point.
    expect(
      normalizeAreaShape({ kind: 'object', at: { x: 0.3 }, take: 'all' }),
    ).toBeNull();
    expect(normalizeAreaShape({ ...shape, take: 'all' })).not.toHaveProperty(
      'take',
    );
    // A box or strokes have one answer.
    const box = { kind: 'object', rect: shape.rect, take: 'part' };
    expect(normalizeAreaShape(box)).toEqual({
      kind: 'object',
      rect: shape.rect,
    });
  });

  it('keep the box of one person, never of everyone', () => {
    const box = { x: 0.1, y: 0, width: 0.2, height: 0.9 };
    const one = { kind: 'people', person: 1, parts: ['hair'], box };
    expect(normalizeAreaShape(one)).toEqual(one);
    expect(normalizeAreaShape({ ...one, person: null })).toEqual({
      kind: 'people',
      person: null,
      parts: ['hair'],
    });
    expect(normalizeAreaShape({ ...one, box: { x: 1 } })).not.toHaveProperty(
      'box',
    );
  });

  it('keep the color picked', () => {
    const color = {
      kind: 'color',
      x: 0.5,
      y: 0.5,
      tolerance: 32,
      contiguous: true,
      color: '#0a141e',
    };
    expect(normalizeAreaShape(color)).toEqual(color);
    expect(normalizeAreaShape({ ...color, color: '#0a141e80' })).toMatchObject({
      color: '#0a141e80',
    });
    expect(normalizeAreaShape({ ...color, color: 'red' })).not.toHaveProperty(
      'color',
    );
  });
});

const S = 10;
/** The model's logits for one answer: 8 in the box (cells), −8 out of it. */
const cells = (left: number, top: number, right: number, bottom: number) =>
  Array.from({ length: S * S }, (_, i) => {
    const [x, y] = [i % S, Math.floor(i / S)];
    return x >= left && x < right && y >= top && y < bottom ? 8 : -8;
  });
const answers = (masks: number[][], scores: number[], view: Rect = WHOLE) =>
  objectAnswers(Float32Array.from(masks.flat()), scores, S, S, view);

describe('what a point is in', () => {
  const shirt = cells(4, 4, 6, 6);
  const upper = cells(3, 3, 7, 7);
  const person = cells(2, 1, 8, 9);

  it('is a part, the middle and the whole, the smallest first, whatever order they come in', () => {
    const found = answers([person, shirt, upper], [0.9, 0.5, 0.6]);
    const inside = found.masks.map(
      (mask) => mask.filter((value) => value >= 128).length,
    );
    expect(inside).toEqual([4, 16, 48]);
    expect(found.boxes).toEqual([
      { x: 0.4, y: 0.4, width: 0.2, height: 0.2 },
      { x: 0.3, y: 0.3, width: 0.4, height: 0.4 },
      { x: 0.2, y: 0.1, width: 0.6, height: 0.8 },
    ]);
    expect(found.takes).toEqual(['part', 'middle', 'whole']);
  });

  it('starts with the largest of those about as likely as the likeliest', () => {
    // 0.1 below the best counts, more does not.
    expect(answers([shirt, upper, person], [0.8, 0.71, 0.69]).first).toBe(
      'middle',
    );
    expect(answers([shirt, upper, person], [0.8, 0.75, 0.71]).first).toBe(
      'whole',
    );
    expect(answers([shirt, upper, person], [0.8, 0.2, 0.3]).first).toBe('part');
  });

  it('offers one of answers about the same', () => {
    // 100 cells against 96: the same thing.
    const all = cells(0, 0, 10, 10);
    const almost = all.map((value, i) => (i < 4 ? -8 : value));
    const found = answers([all, almost, shirt], [0.9, 0.9, 0.2]);
    expect(found.takes).toEqual(['part', 'middle']);
    // The one it starts with is one of those offered.
    expect(found.first).toBe('middle');
    expect(answerOf(found, 'whole').box).toEqual(found.boxes[2]);
    expect(answerOf(found, undefined)).toEqual({
      take: 'middle',
      mask: found.masks[1],
      box: found.boxes[1],
    });
  });

  it('counts what is on the picture alone, and its box there', () => {
    // A tall picture in the middle of the model's square: half of it.
    const view = { x: -0.5, y: 0, width: 2, height: 1 };
    const wide = cells(0, 4, 10, 6);
    const found = answers([wide, upper, shirt], [0.5, 0.5, 0.5], view);
    // 12 cells in the picture's 6 columns, not 20: fewer than the 16 of the next.
    expect(found.boxes[1]).toEqual({ x: 0, y: 0.4, width: 1, height: 0.2 });
    expect(found.takes).toEqual(['part', 'middle', 'whole']);
  });

  it('is nothing where no answer has a cell', () => {
    const none = cells(0, 0, 0, 0);
    const found = answers([none, none, none], [0.9, 0.8, 0.7]);
    expect(answerOf(found, undefined).box).toBeNull();
    expect(found.takes).toEqual([]);
  });
});

describe('one person', () => {
  const persons = [
    { box: { x: 0, y: 0.1, width: 0.3, height: 0.9 }, face: 0 },
    // A child before an adult: in the adult's box.
    { box: { x: 0.5, y: 0.5, width: 0.1, height: 0.4 }, face: 1 },
    { box: { x: 0.4, y: 0, width: 0.4, height: 1 }, face: 2 },
  ];

  it('is told by the box they were in, a crop moved with it, not by the number', () => {
    // The first cut off: the picture's left 0.35 gone.
    const left = 0.35;
    const now = persons.slice(1).map(({ box, face }) => ({
      face,
      box: { ...box, x: (box.x - left) / 0.65, width: box.width / 0.65 },
    }));
    expect(personIn(now, { person: 1, box: now[0].box })).toBe(0);
    expect(personIn(now, { person: 2, box: now[1].box })).toBe(1);
    // Half of the adult cut off, the box as it was: past the picture.
    const half = { x: -0.2, y: 0, width: 0.6, height: 1 };
    expect(
      personIn([{ box: { x: 0, y: 0, width: 0.38, height: 1 }, face: 0 }], {
        person: 2,
        box: half,
      }),
    ).toBe(0);
  });

  it('is no one when none is there any more', () => {
    expect(
      personIn(persons, {
        person: 0,
        box: { x: 0.85, y: 0, width: 0.1, height: 1 },
      }),
    ).toBeNull();
    expect(
      personIn(persons, {
        person: 0,
        box: { x: -0.4, y: 0, width: 0.3, height: 1 },
      }),
    ).toBeNull();
  });

  it('is the number where no box was kept', () => {
    expect(personIn(persons, { person: 2 })).toBe(2);
    expect(personIn(persons, { person: 3 })).toBeNull();
  });
});

/** Pixels from rows of letters. */
const COLORS: Record<string, number[]> = {
  r: [250, 10, 10, 255],
  s: [240, 20, 20, 255],
  b: [10, 10, 250, 255],
  '.': [0, 0, 0, 0],
};
const pixels = (rows: string[]) =>
  Uint8ClampedArray.from(
    rows.flatMap((row) => [...row].flatMap((c) => COLORS[c])),
  );
const drawn = (mask: Uint8Array | Uint8ClampedArray, width: number) =>
  Array.from({ length: mask.length / width }, (_, y) =>
    [...mask.subarray(y * width, (y + 1) * width)]
      .map((value) => (value ? '#' : '-'))
      .join(''),
  );

describe('a color picked', () => {
  const rows = ['rrbbr', 'bbbbr', 'srbbr', 'rrbrr'];
  const data = pixels(rows);
  const [w, h] = [5, 4];
  const pick = (
    at: { x: number; y: number; color?: string },
    contiguous = true,
    tolerance = 32,
  ) => drawn(colorMask(data, w, h, { tolerance, contiguous, ...at }), w);

  it('is told as it is', () => {
    expect(colorAt(data, w, h, 0, 2)).toBe('#f01414');
    expect(colorAt(pixels(['.']), 1, 1, 0, 0)).toBe('#00000000');
    // Off the picture: the nearest of its pixels, as it is selected from.
    expect(colorAt(data, w, h, 9, -3)).toBe('#fa0a0a');
  });

  it('is joined from the pixel, whatever color was kept, while it is on the picture', () => {
    const joined = ['##---', '-----', '-----', '-----'];
    expect(pick({ x: 0, y: 0 })).toEqual(joined);
    expect(pick({ x: 0, y: 0, color: '#0a0afa' })).toEqual(joined);
  });

  it('is joined from the side it was cut off at, in the color it was', () => {
    // Past the left: what of the left column is red.
    expect(pick({ x: -20, y: 2, color: '#fa0a0a' })).toEqual([
      '##---',
      '-----',
      '##---',
      '##---',
    ]);
    // Past the right and the bottom: both sides.
    expect(pick({ x: 30, y: 9, color: '#fa0a0a' })).toEqual([
      '----#',
      '----#',
      '##--#',
      '##-##',
    ]);
    // None of it there: none selected.
    expect(pick({ x: 2, y: -5, color: '#00ff00' })).toEqual([
      '-----',
      '-----',
      '-----',
      '-----',
    ]);
    // Anywhere, not only joined.
    expect(pick({ x: -20, y: 2, color: '#fa0a0a' }, false, 0)).toEqual([
      '##--#',
      '----#',
      '-#--#',
      '##-##',
    ]);
  });

  it('is on the picture still at its very edge, where a press past it is put', () => {
    expect(pick({ x: 5, y: 4, color: '#fa0a0a' })).toEqual(
      pick({ x: 4, y: 3 }),
    );
  });

  it('is what it was before where no color was kept: the nearest pixel’s', () => {
    expect(pick({ x: 30, y: -4 })).toEqual(pick({ x: 4, y: 0 }));
  });

  it('is joined to every pixel side by side with it, as a flood finds them', () => {
    // A comb and a spiral of random pixels against the plain definition.
    const [W, H] = [37, 29];
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let round = 0; round < 20; round++) {
      const map = Array.from({ length: W * H }, () => random() < 0.62);
      const picture = new Uint8ClampedArray(W * H * 4);
      map.forEach((red, i) => {
        picture.set(red ? COLORS.r : COLORS.b, i * 4);
      });
      const [x, y] = [Math.floor(random() * W), Math.floor(random() * H)];
      const want = new Uint8Array(W * H);
      const queue = [y * W + x];
      const is = map[y * W + x];
      while (queue.length) {
        const at = queue.pop() as number;
        if (want[at] || map[at] !== is) continue;
        want[at] = 255;
        if (at % W) queue.push(at - 1);
        if (at % W < W - 1) queue.push(at + 1);
        if (at >= W) queue.push(at - W);
        if (at + W < W * H) queue.push(at + W);
      }
      const got = colorMask(picture, W, H, {
        x,
        y,
        tolerance: 32,
        contiguous: true,
      });
      expect(drawn(got, W)).toEqual(drawn(want, W));
      const rgba = selectColor(picture, W, H, {
        x,
        y,
        tolerance: 32,
        contiguous: true,
      });
      expect([...rgba].filter((_, i) => i % 4 === 3)).toEqual([...got]);
    }
  });
});
