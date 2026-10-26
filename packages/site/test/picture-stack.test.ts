import { describe, expect, it } from 'vitest';

import { stackAsks } from '../src/shared/lib/picture-stack';

/** The pictures of a 7-picture stack the page has asked for. */
const asked = (stack: Parameters<typeof stackAsks>[1]) =>
  Array.from({ length: 7 }, (_, at) => at).filter((at) => stackAsks(at, stack));

describe('a stack of pictures', () => {
  it('asks for the first screen’s picture alone until it is in', () => {
    expect(asked({ first: 6, firstIn: false, furthest: -1 })).toEqual([6]);
    expect(asked({ first: 6, firstIn: false, furthest: 4 })).toEqual([6]);
  });

  it('then asks for the next two ahead of the story, keeping what it asked for', () => {
    expect(asked({ first: 6, firstIn: true, furthest: -1 })).toEqual([0, 1, 6]);
    expect(asked({ first: 6, firstIn: true, furthest: 2 })).toEqual([
      0, 1, 2, 3, 4, 6,
    ]);
    expect(asked({ first: 6, firstIn: true, furthest: 5 })).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
  });
});
