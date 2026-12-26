import { describe, expect, it } from 'vitest';

import {
  type ObjectAnswers,
  strokeAsk,
  underStroke,
} from '../../src/selection/objects';

/*
 * What a brush finds with the object model (docs/build/items/S-25.md): what
 * it is asked, and which of its three answers is what was meant.
 */

const SIZE = { width: 400, height: 400 };
const S = 40;

type Box = readonly [x: number, y: number, width: number, height: number];
/** A mask of the answer's grid that is these boxes, 0–1. */
function boxes(...all: Box[]) {
  const mask = new Uint8ClampedArray(S * S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const [u, v] = [(x + 0.5) / S, (y + 0.5) / S];
      if (
        all.some(
          ([left, top, width, height]) =>
            u >= left && u < left + width && v >= top && v < top + height,
        )
      ) {
        mask[y * S + x] = 255;
      }
    }
  }
  return mask;
}
const answers = (
  masks: Uint8ClampedArray[],
  scores = [0.8, 0.8, 0.8],
): ObjectAnswers => ({
  masks,
  scores,
  boxes: masks.map(() => null),
  first: 'whole',
  takes: [],
  width: S,
  height: S,
  view: { x: 0, y: 0, width: 1, height: 1 },
});
const grid = (mask: Uint8ClampedArray) =>
  Uint8Array.from(mask, (value) => (value ? 1 : 0));

const stroke = (x: number, y: number, long: number, erase = false) => ({
  points: [x, y, x + long, y],
  size: 5,
  ...(erase ? { erase } : {}),
});

const BAG: Box = [0.4, 0.5, 0.2, 0.15];
const COAT: Box = [0.3, 0.3, 0.4, 0.5];
const PERSON: Box = [0.3, 0.1, 0.4, 0.8];
const CAR: Box = [0.72, 0.1, 0.26, 0.8];
const [bag, coat, person, car] = [BAG, COAT, PERSON, CAR].map((box) =>
  boxes(box),
);

describe('the thing under a stroke', () => {
  it('is asked for by three points along it, and one on each of those that did the other thing', () => {
    const { is, not } = strokeAsk([
      stroke(0.35, 0.2, 0.2),
      stroke(0.45, 0.55, 0.1, true),
      stroke(0.35, 0.4, 0.2),
    ]);
    expect(is.map(({ x }) => x)).toEqual(
      [0.35, 0.45, 0.55].map((x) => expect.closeTo(x, 5)),
    );
    expect(not).toEqual([
      { x: expect.closeTo(0.5, 5), y: expect.closeTo(0.55, 5) },
    ]);
  });

  it('is the largest of those that cover it about as well, and the surest of all', () => {
    const on = [stroke(0.42, 0.55, 0.15)];
    const all = answers([bag, coat, person]);
    expect(underStroke(all, on, SIZE, null)).toBe(person);
    const sure = answers([bag, coat, person], [0.95, 0.75, 0.6]);
    expect(underStroke(sure, on, SIZE, null)).toBe(bag);
    // Painted past the bag: that isn't it.
    const past = [stroke(0.32, 0.55, 0.35)];
    expect(underStroke(sure, past, SIZE, null)).toBe(coat);
  });

  it('is not one that takes in what was painted away', () => {
    const strokes = [
      stroke(0.42, 0.2, 0.15),
      stroke(0.42, 0.55, 0.15, true),
      stroke(0.35, 0.35, 0.3),
    ];
    const rest = boxes([0.3, 0.1, 0.4, 0.38]);
    expect(
      underStroke(answers([rest, coat, person]), strokes, SIZE, grid(person)),
    ).toBe(rest);
  });

  it('taken away is the smallest, and never all that was brushed in', () => {
    const away = stroke(0.42, 0.55, 0.15, true);
    const strokes = [stroke(0.35, 0.35, 0.3), away];
    const all = answers([bag, coat, person]);
    expect(underStroke(all, strokes, SIZE, grid(person))).toBe(bag);
    // Nothing but the person: only what was painted, then.
    expect(
      underStroke(
        answers([person, person, person]),
        strokes,
        SIZE,
        grid(person),
      ),
    ).toBeNull();
  });

  it('taken away may be most of what is selected, when something brushed in stays', () => {
    const strokes = [
      stroke(0.42, 0.55, 0.15),
      stroke(0.78, 0.5, 0.15),
      stroke(0.78, 0.6, 0.15, true),
    ];
    const both = boxes(BAG, CAR);
    expect(
      underStroke(answers([car, car, car]), strokes, SIZE, grid(both)),
    ).toBe(car);
  });

  it('taken away from what was selected some other way is less than half of it', () => {
    const away = [stroke(0.42, 0.55, 0.15, true)];
    expect(
      underStroke(answers([bag, person, person]), away, SIZE, grid(person)),
    ).toBe(bag);
    expect(
      underStroke(answers([coat, person, person]), away, SIZE, grid(person)),
    ).toBeNull();
  });
});
