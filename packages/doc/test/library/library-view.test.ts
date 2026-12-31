import { describe, expect, it } from 'vitest';

import {
  type FileMetadata,
  filterItems,
  type LibraryItem,
  libraryFacets,
  monthTaken,
  NO_INFO,
  type PhotoInfo,
  sortItems,
} from '../../src';

const item = (
  id: string,
  {
    name = `${id}.jpg`,
    at = 0,
    info,
    file,
  }: {
    name?: string;
    at?: number;
    info?: Partial<PhotoInfo>;
    file?: FileMetadata;
  } = {},
): LibraryItem => ({
  id,
  name,
  createdAt: at,
  updatedAt: at,
  edited: false,
  info: { ...NO_INFO, ...info },
  file: file ?? null,
});

const ids = (items: LibraryItem[]) => items.map(({ id }) => id).join('');

describe('the order of the library', () => {
  it('goes by name as a person reads it', () => {
    const items = [
      item('a', { name: 'IMG_10.jpg' }),
      item('b', { name: 'IMG_2.jpg' }),
      item('c', { name: 'beach.jpg' }),
    ];
    expect(ids(sortItems(items, { by: 'name', down: false }))).toBe('cba');
    expect(ids(sortItems(items, { by: 'name', down: true }))).toBe('abc');
  });

  it('keeps photos it says nothing of last, both ways', () => {
    const items = [
      item('a'),
      item('b', { file: { taken: '2026-09-02T10:00:00' } }),
      item('c', { file: { taken: '2026-09-01T10:00:00' } }),
      // What the person says of when comes before what the file does.
      item('d', {
        info: { taken: '2026-09-03T10:00:00' },
        file: { taken: '2020-01-01T10:00:00' },
      }),
    ];
    expect(ids(sortItems(items, { by: 'taken', down: true }))).toBe('dbca');
    expect(ids(sortItems(items, { by: 'taken', down: false }))).toBe('cbda');
    const rated = [
      item('a'),
      item('b', { info: { rating: 2 } }),
      item('c', { info: { rating: 5 } }),
    ];
    expect(ids(sortItems(rated, { by: 'rating', down: true }))).toBe('cba');
    expect(ids(sortItems(rated, { by: 'rating', down: false }))).toBe('bca');
  });

  it('keeps the photos of one import in the order they were taken', () => {
    const items = ['03', '01', '02'].map((second) =>
      item(second, {
        at: 5,
        name: 'IMG.jpg',
        file: { taken: `2026-09-01T10:00:${second}` },
      }),
    );
    for (const down of [true, false]) {
      expect(ids(sortItems(items, { by: 'added', down }))).toBe('010203');
    }
  });

  it('goes by the space each takes', () => {
    const space = new Map([
      ['a', 10],
      ['b', 3000],
    ]);
    const items = [item('a'), item('b'), item('c')];
    expect(ids(sortItems(items, { by: 'space', down: true }, space))).toBe(
      'bac',
    );
  });
});

describe('what there is to filter by', () => {
  it('counts each photo once', () => {
    const facets = libraryFacets([
      item('a', {
        info: { keywords: ['Paris', 'trip'], label: 'red' },
        file: {
          camera: 'Canon EOS R5',
          keywords: ['paris'],
          taken: '2026-08-31T23:59:59',
        },
      }),
      item('b', {
        info: { keywords: ['paris'] },
        file: { camera: 'Canon EOS R5', taken: '2026-09-01T00:00:00' },
      }),
      item('c', { file: { camera: 'FUJIFILM X-T5' } }),
    ]);
    expect(facets).toEqual({
      cameras: [
        { value: 'Canon EOS R5', count: 2 },
        { value: 'FUJIFILM X-T5', count: 1 },
      ],
      keywords: [
        { value: 'Paris', count: 2 },
        { value: 'trip', count: 1 },
      ],
      months: [
        { value: '2026-09', count: 1 },
        { value: '2026-08', count: 1 },
      ],
      labels: [{ value: 'red', count: 1 }],
    });
  });

  it('makes a month the photos taken in it, to its last moment', () => {
    const items = [
      item('a', { file: { taken: '2026-08-31T23:59:59' } }),
      item('b', { file: { taken: '2026-09-01T00:00:00' } }),
      item('c', { file: { taken: '2026-12-31T23:59:59' } }),
    ];
    const taken = (month: string) =>
      ids(filterItems(items, monthTaken(month), 0));
    expect(taken('2026-08')).toBe('a');
    expect(taken('2026-09')).toBe('b');
    expect(taken('2026-12')).toBe('c');
  });
});
