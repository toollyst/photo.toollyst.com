import { describe, expect, it } from 'vitest';
import type { StepJob } from '../../../src/render/protocol';
import {
  AT_ONCE_MS,
  changedValue,
  type Pace,
  paceAfter,
  paceBefore,
} from '../../../src/render/screen/part-pace';
import { middleOf, piecesRound } from '../../../src/render/screen/part-pieces';

/*
 * On a dense screen what is seen of a photo at 100 % is four times what it
 * was: a value dragged is drawn in the middle first, and over all of it only
 * where that has shown to be quick (S-26).
 */

const step = (kind: string, props: Record<string, unknown>): StepJob => ({
  id: kind,
  enabled: true,
  layers: [{ id: `${kind}-layer`, kind, props }],
});

/** What is seen, and its middle, in pixels. */
const ALL = 4_450_000;
const MIDDLE = 1_110_000;

/** A screen that draws what it is given, a value after another: which pictures were of all that is seen. */
function screen() {
  let pace: Pace | null = null;
  let now = 0;
  let place = 'here';
  return {
    /** Draws the steps, taking `per` ms for what the middle is, and says how much of what is seen it drew. */
    draw(steps: StepJob[], per: number) {
      const next = paceBefore(pace, { steps, place, at: now });
      const pixels = next.whole ? ALL : MIDDLE;
      now += 100;
      pace = paceAfter(next, {
        ms: (per * pixels) / MIDDLE,
        pixels,
        all: ALL,
        at: now,
      });
      return next.whole ? 'all' : 'middle';
    },
    rest(ms: number) {
      now += ms;
    },
    move() {
      place += '.';
    },
  };
}

const QUICK = 5;
const SLOW = 160;

describe('how much of the screen a dragged value is drawn on', () => {
  const sharp = (amount: number, radius = 1) => [
    step('sharpen', { amount, radius }),
    step('grain', { amount: 20, size: 1 }),
  ];
  const noise = (luminance: number) => [step('noise-reduction', { luminance })];

  it('is all of it once two pictures of the value were quick, and stays so', () => {
    const { draw } = screen();
    expect(draw(sharp(10), QUICK)).toBe('middle');
    expect(draw(sharp(12), QUICK)).toBe('middle');
    expect(draw(sharp(14), QUICK)).toBe('middle');
    expect(draw(sharp(16), QUICK)).toBe('all');
    // A slow one on the way doesn't shrink it under the hand.
    expect(draw(sharp(18), SLOW)).toBe('all');
    expect(draw(sharp(20), SLOW)).toBe('all');
  });

  it('begins with the middle for another value, however quick the last was', () => {
    const { draw } = screen();
    for (const amount of [10, 12, 14, 16]) draw(sharp(amount), QUICK);
    expect(draw(sharp(16, 1.2), SLOW)).toBe('middle');
    expect(draw(sharp(16, 1.4), SLOW)).toBe('middle');
    expect(draw(sharp(16, 1.6), SLOW)).toBe('middle');
    expect(draw(sharp(18, 1.6), QUICK)).toBe('middle');
  });

  it('is the middle for a slow value brought to 0 and up again', () => {
    const { draw } = screen();
    for (const luminance of [40, 20, 5]) {
      expect(draw(noise(luminance), SLOW)).toBe('middle');
    }
    // Nothing is drawn at 0: one such picture says nothing of the next.
    expect(draw(noise(0), 0.1)).toBe('middle');
    expect(draw(noise(5), SLOW)).toBe('middle');
    expect(draw(noise(10), SLOW)).toBe('middle');
  });

  it('is so when it rested at 0, where the same is drawn again and again', () => {
    const { draw, rest } = screen();
    for (const luminance of [40, 20]) draw(noise(luminance), SLOW);
    expect(draw(noise(0), 0.1)).toBe('middle');
    // The same steps sent again, and the rest of the screen drawn meanwhile
    // (which isn't told here: it is no picture of a new value).
    rest(300);
    for (let i = 0; i < 3; i++) expect(draw(noise(0), 0.1)).toBe('middle');
    expect(draw(noise(5), SLOW)).toBe('middle');
    expect(draw(noise(10), SLOW)).toBe('middle');
  });

  it('goes on after a short rest, and is forgotten after a long one or with the view moved', () => {
    const { draw, rest, move } = screen();
    for (const amount of [10, 12, 14]) draw(sharp(amount), QUICK);
    rest(2000);
    expect(draw(sharp(16), QUICK)).toBe('all');
    rest(11_000);
    expect(draw(sharp(18), QUICK)).toBe('middle');
    for (const amount of [20, 22]) draw(sharp(amount), QUICK);
    expect(draw(sharp(24), QUICK)).toBe('all');
    move();
    expect(draw(sharp(26), QUICK)).toBe('middle');
  });

  it('counts by the pixels: what is quick in the middle may not be over all', () => {
    const { draw } = screen();
    const over = (AT_ONCE_MS * MIDDLE) / ALL + 1;
    for (const amount of [10, 12, 14, 16, 18]) {
      expect(draw(sharp(amount), over)).toBe('middle');
    }
  });
});

describe('the one value two pictures differ by', () => {
  const steps = [
    step('sharpen', { amount: 40, radius: 1 }),
    step('grain', { amount: 20, size: 1 }),
  ];
  it('is named, and none when more or anything else does', () => {
    const [first, second] = steps;
    const louder = step('grain', { amount: 21, size: 1 });
    expect(changedValue(steps, structuredClone(steps))).toBe('');
    const named = changedValue(steps, [first, louder]);
    expect(named).toBeTruthy();
    expect(changedValue([first, louder], steps)).toBe(named);
    expect(
      changedValue(steps, [first, step('grain', { amount: 20, size: 2 })]),
    ).not.toBe(named);
    expect(
      changedValue(steps, [step('sharpen', { amount: 41, radius: 1 }), louder]),
    ).toBeNull();
    expect(
      changedValue(steps, [first, step('grain', { amount: 21, size: 2 })]),
    ).toBeNull();
    expect(changedValue(steps, [first])).toBeNull();
    expect(
      changedValue(steps, [first, { ...second, enabled: false }]),
    ).toBeNull();
  });
});

describe('the middle of what is seen, and what is round it', () => {
  const area = ({ width, height }: { width: number; height: number }) =>
    width * height;

  it('is all of it where a CSS pixel shows no more than a pixel of the photo', () => {
    const seen = { x: 1200, y: 300, width: 961, height: 753 };
    const middle = middleOf(seen, { width: 960, height: 752 });
    expect(middle).toEqual(seen);
    expect(piecesRound(seen, middle)).toEqual([]);
  });

  it.each([
    [2, 4],
    [3, 8],
  ])(
    'at %i screen pixels to a CSS pixel leaves pieces no larger than it, that cover the rest once',
    (ratio, count) => {
      const room = { width: 1112, height: 854 };
      const seen = {
        x: 407,
        y: 91,
        width: room.width * ratio,
        height: room.height * ratio,
      };
      const middle = middleOf(seen, room);
      expect(middle).toMatchObject(room);
      // As far from either side, to a pixel.
      const after = seen.x + seen.width - middle.x - middle.width;
      expect(Math.abs(middle.x - seen.x - after)).toBeLessThanOrEqual(1);
      const pieces = piecesRound(seen, middle);
      expect(pieces).toHaveLength(count);
      for (const piece of pieces) {
        expect(area(piece)).toBeGreaterThan(0);
        expect(area(piece)).toBeLessThanOrEqual(area(middle));
      }
      const all = [middle, ...pieces];
      expect(all.reduce((sum, each) => sum + area(each), 0)).toBe(area(seen));
      for (const [i, a] of all.entries()) {
        expect(a.x).toBeGreaterThanOrEqual(seen.x);
        expect(a.y + a.height).toBeLessThanOrEqual(seen.y + seen.height);
        for (const b of all.slice(i + 1)) {
          const apart =
            a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y;
          expect(apart).toBe(true);
        }
      }
    },
  );

  it('has none beside it where the photo ends within it', () => {
    const seen = { x: 0, y: 500, width: 700, height: 1700 };
    const middle = middleOf(seen, { width: 350, height: 850 });
    expect(middle.width).toBe(350);
    const narrow = middleOf(seen, { width: 700, height: 850 });
    expect(narrow).toEqual({ x: 0, y: 925, width: 700, height: 850 });
    expect(piecesRound(seen, narrow)).toEqual([
      { x: 0, y: 500, width: 700, height: 425 },
      { x: 0, y: 1775, width: 700, height: 425 },
    ]);
  });
});
