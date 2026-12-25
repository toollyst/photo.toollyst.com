import { describe, expect, it } from 'vitest';

import { needOf } from '../../src/shared/models';

/* What the screen says of the models something takes: two of them are one thing to the person. */

const ITEMS = ['people', 'faces'];
const gone = { here: false, bytes: 100 };
const here = { here: true, bytes: 100 };

describe('the models something needs', () => {
  it('are asked for until the device has said of each', () => {
    expect(needOf(ITEMS, { people: here }, {})).toEqual({ state: 'asking' });
    expect(needOf([], {}, {})).toEqual({ state: 'here' });
  });

  it('are one size together, of those that are missing', () => {
    expect(needOf(ITEMS, { people: gone, faces: gone }, {})).toEqual({
      state: 'missing',
      bytes: 200,
    });
    expect(needOf(ITEMS, { people: here, faces: gone }, {})).toEqual({
      state: 'missing',
      bytes: 100,
    });
    expect(needOf(ITEMS, { people: here, faces: here }, {})).toEqual({
      state: 'here',
    });
  });

  it('come as one, and never go back when one of them is there', () => {
    const coming = (received: number) =>
      ({ status: 'downloading', received, total: 100 }) as const;
    const all = { people: gone, faces: gone };
    expect(
      needOf(ITEMS, all, { people: coming(40), faces: coming(20) }, ITEMS),
    ).toEqual({ state: 'getting', received: 60, bytes: 200 });
    expect(
      needOf(ITEMS, { ...all, people: here }, { faces: coming(20) }, ITEMS),
    ).toEqual({ state: 'getting', received: 120, bytes: 200 });
    // Begun elsewhere (Settings): its own is all there is to tell of.
    expect(
      needOf(ITEMS, { ...all, people: here }, { faces: coming(20) }),
    ).toEqual({ state: 'getting', received: 20, bytes: 100 });
  });

  it('say when one failed, and that it came but could not be kept', () => {
    const all = { people: gone, faces: gone };
    const failed = { status: 'failed', message: 'no' } as const;
    expect(needOf(ITEMS, all, { faces: failed })).toEqual({
      state: 'failed',
      bytes: 200,
      unkept: false,
    });
    expect(
      needOf(ITEMS, all, { faces: { ...failed, unkept: true } }),
    ).toMatchObject({ unkept: true });
  });
});
