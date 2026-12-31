import { describe, expect, it } from 'vitest';

import {
  type KeywordEntry,
  keywordRows,
  keywordsLike,
  keywordsNearby,
  type LibraryItem,
  NO_INFO,
  sharedInfo,
} from '../../src';

const item = (
  id: string,
  keywords: string[],
  taken?: string,
  more: Partial<LibraryItem['info']> = {},
): LibraryItem => ({
  id,
  name: `${id}.jpg`,
  createdAt: 0,
  updatedAt: 0,
  edited: false,
  info: { ...NO_INFO, keywords, ...(taken ? { taken } : {}), ...more },
  file: null,
});

const LIST: KeywordEntry[] = [
  { name: 'Europe', parent: 'Places' },
  { name: 'Places' },
  { name: 'Paris', parent: 'Europe' },
  { name: 'Lisbon', parent: 'Europe' },
  { name: 'Unused' },
];

describe('the keywords as a tree', () => {
  const items = [
    item('a', ['paris', 'Lisbon']),
    item('b', ['Lisbon', 'dog']),
    item('c', []),
  ];
  const rows = (...open: string[]) =>
    keywordRows(LIST, items, new Set(open)).map(
      ({ name, depth, count }) => `${'-'.repeat(depth)}${name} ${count}`,
    );

  it('counts each photo once at every level, what is closed too', () => {
    expect(rows()).toEqual(['dog 1', 'Places 2', 'Unused 0']);
    expect(rows('places', 'europe')).toEqual([
      'dog 1',
      'Places 2',
      '-Europe 2',
      '--Lisbon 2',
      '--Paris 1',
      'Unused 0',
    ]);
  });

  it('says which has more under it, and which only photos say', () => {
    const [dog, places] = keywordRows(LIST, items, new Set());
    expect(dog).toMatchObject({ loose: true, parent: false });
    expect(places).toMatchObject({ loose: false, parent: true, open: false });
  });

  it('takes thousands of keywords and photos in a moment', () => {
    const list = Array.from({ length: 3000 }, (_, i) => ({
      name: `k${i}`,
      ...(i ? { parent: `k${Math.floor(i / 10)}` } : {}),
    }));
    const many = Array.from({ length: 5000 }, (_, i) =>
      item(`p${i}`, [`k${i % 3000}`, `k${(i * 7) % 3000}`]),
    );
    const start = performance.now();
    const [top] = keywordRows(list, many, new Set());
    expect(performance.now() - start).toBeLessThan(400);
    expect(top.count).toBe(5000);
  });
});

describe('what several photos have in common', () => {
  it('is what all of them say, and says where they differ', () => {
    const { texts, keywords } = sharedInfo([
      item('a', ['sea', 'Dog'], undefined, { title: 'One', creator: 'S' }),
      item('b', ['dog'], undefined, { title: 'Two', creator: 'S' }),
    ]);
    expect(texts.title).toEqual({ value: null, mixed: true });
    expect(texts.creator).toEqual({ value: 'S', mixed: false });
    expect(texts.caption).toEqual({ value: null, mixed: false });
    expect(keywords).toEqual([
      { name: 'Dog', count: 2 },
      { name: 'sea', count: 1 },
    ]);
  });
});

describe('keywords a photo may take', () => {
  it('are those of the photos taken with it, the nearest first', () => {
    const at = (hour: number) =>
      `2026-05-01T${String(hour).padStart(2, '0')}:00:00`;
    const chosen = item('a', ['trip'], at(12));
    const items = [
      chosen,
      item('b', ['trip', 'beach'], at(12)),
      item('c', ['museum'], at(17)),
      item('d', ['museum'], at(17)),
      item('e', ['home'], '2026-05-03T12:00:00'),
      item('f', ['undated']),
    ];
    expect(keywordsNearby([chosen], items, 5)).toEqual(['beach', 'museum']);
    expect(keywordsNearby([item('g', [])], items, 5)).toEqual([]);
  });

  it('go on from what is typed, by their words', () => {
    const known = ['New York', 'York', 'york', 'Yosemite', 'Royal'];
    expect(keywordsLike(known, 'yo', [], 5)).toEqual([
      'York',
      'Yosemite',
      'New York',
    ]);
    expect(keywordsLike(known, 'yo', ['YORK'], 1)).toEqual(['Yosemite']);
    expect(keywordsLike(known, '  ', [], 5)).toEqual([]);
  });
});
