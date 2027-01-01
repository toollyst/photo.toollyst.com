import { describe, expect, it } from 'vitest';

import { duplicateGroups, type KeptPhoto, mayBeOne } from '../../src';

const photo = (id: string, more: Partial<KeptPhoto> = {}): KeptPhoto => ({
  id,
  ref: id,
  raw: false,
  edited: false,
  marked: false,
  pixels: 1000,
  bytes: 100,
  createdAt: 0,
  ...more,
});

describe('photos kept twice', () => {
  it('those taken at other times, a RAW and its JPEG, and virtual copies are not one', () => {
    const at = (taken: string) => photo(taken, { taken });
    expect(mayBeOne(at('2026-01-01T10:00:00'), at('2026-01-01T10:00:01'))).toBe(
      false,
    );
    expect(mayBeOne(at('2026-01-01T10:00:00'), photo('b'))).toBe(true);
    expect(mayBeOne(photo('a', { raw: true }), photo('b'))).toBe(false);
    expect(mayBeOne(photo('a', { ref: 'f' }), photo('b', { ref: 'f' }))).toBe(
      false,
    );
    expect(mayBeOne(photo('a', { ref: null }), photo('b', { ref: null }))).toBe(
      true,
    );
  });

  it('go together however they were found, the one worth keeping first', () => {
    const photos = [
      photo('small', { pixels: 10 }),
      photo('alone'),
      photo('large'),
      photo('packed', { bytes: 50 }),
      photo('x', { createdAt: 2 }),
      photo('y', { createdAt: 1 }),
    ];
    expect(
      duplicateGroups(photos, [
        [4, 5],
        [2, 3],
        [0, 3],
      ]),
    ).toEqual([
      ['large', 'packed', 'small'],
      ['y', 'x'],
    ]);
    expect(duplicateGroups(photos, [])).toEqual([]);
  });

  it('what the person worked on is kept before a larger one', () => {
    const photos = [
      photo('large'),
      photo('marked', { pixels: 10, marked: true }),
      photo('edited', { pixels: 10, edited: true }),
    ];
    expect(
      duplicateGroups(photos, [
        [0, 1],
        [1, 2],
      ]),
    ).toEqual([['edited', 'marked', 'large']]);
  });
});
