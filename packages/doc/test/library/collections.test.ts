import { describe, expect, it } from 'vitest';

import {
  addCollection,
  type Collection,
  collectionItems,
  collectionRows,
  collectWorks,
  inOwnOrder,
  type LibraryItem,
  moveCollection,
  NO_INFO,
  orderWorks,
  readCollections,
  removeCollection,
} from '../../src/index';

const item = (id: string, rating = 0): LibraryItem =>
  ({
    id,
    name: id,
    createdAt: 0,
    updatedAt: 0,
    edited: false,
    info: { ...NO_INFO, rating },
    file: null,
  }) as LibraryItem;

const ITEMS = [item('a', 5), item('b'), item('c'), item('d', 5)];
const ids = (of: readonly { id: string }[]) => of.map(({ id }) => id).join('');

/** Trips, holding Europe, holding Rome; and the best, beside Europe. */
const ALL: Collection[] = [
  { id: 'trips', name: 'Trips', set: true },
  { id: 'europe', name: 'Europe', set: true, in: 'trips' },
  { id: 'rome', name: 'Rome', works: ['c', 'b'], in: 'europe' },
  { id: 'best', name: 'Best', smart: { minRating: 5 }, in: 'trips' },
  { id: 'home', name: 'Home', works: ['b'] },
];

describe('sets of collections', () => {
  it('have the photos of all they hold, each once, and not those outside', () => {
    expect(ids(collectionItems(ALL[0], ITEMS, 0, ALL))).toBe('abcd');
    expect(ids(collectionItems(ALL[1], ITEMS, 0, ALL))).toBe('bc');
  });

  it('go in one another, never in themselves', () => {
    expect(moveCollection(ALL, 'trips', 'europe')).toBeNull();
    expect(moveCollection(ALL, 'trips', 'trips')).toBeNull();
    expect(moveCollection(ALL, 'home', 'rome')).toBeNull();
    expect(moveCollection(ALL, 'home', null)).toBeNull();
    const moved = moveCollection(ALL, 'home', 'europe') ?? [];
    expect(ids(collectionItems(moved[1], ITEMS, 0, moved))).toBe('bc');
    const top = moveCollection(moved, 'europe', null) ?? [];
    expect(collectionRows(top).map(({ depth }) => depth)).toEqual([
      0, 1, 0, 1, 1,
    ]);
  });

  it('show in a list as a tree, a closed one as one row', () => {
    const named = (closed: string[] = []) =>
      collectionRows(ALL, new Set(closed)).map(
        ({ collection, depth }) => `${depth}${collection.id}`,
      );
    expect(named()).toEqual(['0trips', '1europe', '2rome', '1best', '0home']);
    expect(named(['europe'])).toEqual(['0trips', '1europe', '1best', '0home']);
    expect(named(['trips'])).toEqual(['0trips', '0home']);
  });

  it('leave what they held in their place when they go', () => {
    const left = removeCollection(ALL, 'europe') ?? [];
    expect(left.find(({ id }) => id === 'rome')?.in).toBe('trips');
    const top = removeCollection(left, 'trips') ?? [];
    expect(top.every((each) => each.in === undefined)).toBe(true);
    expect(top).toHaveLength(3);
  });

  it('read back as kept; one in a set that is gone, or round in a ring, is at the top', () => {
    expect(readCollections(JSON.parse(JSON.stringify(ALL)))).toEqual(ALL);
    const damaged = readCollections([
      { id: 'a', name: 'A', set: true, in: 'b' },
      { id: 'b', name: 'B', set: true, in: 'a' },
      { id: 'c', name: 'C', works: [], in: 'gone' },
      { id: 'd', name: 'D', works: [], in: 'c' },
    ]);
    expect(damaged.map((each) => each.in)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    // None is lost from the list.
    expect(collectionRows(damaged)).toHaveLength(4);
  });

  it('take a new collection in, and no photo of their own', () => {
    const { collections } = addCollection(
      ALL,
      'Paris',
      { works: ['a'] },
      'paris',
      'europe',
    );
    expect(ids(collectionItems(ALL[1], ITEMS, 0, collections))).toBe('abc');
    expect(collectWorks(ALL, 'trips', ['a'])).toBeNull();
  });
});

describe('a collection’s own order', () => {
  const four: Collection[] = [
    { id: 'one', name: 'One', works: ['a', 'b', 'c', 'd'] },
  ];
  const order = (works: string[], before: string | null, from = four) => {
    const next = orderWorks(from, 'one', works, before);
    return next && 'works' in next[0] ? next[0].works.join('') : null;
  };

  it('photos go before another, together and in the order given', () => {
    expect(order(['d'], 'a')).toBe('dabc');
    expect(order(['a'], null)).toBe('bcda');
    expect(order(['d', 'a'], 'c')).toBe('bdac');
  });

  it('dropped on one of their own they go where it was', () => {
    expect(order(['b', 'c'], 'c')).toBeNull();
    expect(order(['a', 'c'], 'c')).toBe('bacd');
    expect(order(['c', 'd'], 'd')).toBeNull();
  });

  it('one that isn’t in it moves nothing', () => {
    expect(order(['x'], 'a')).toBeNull();
    expect(orderWorks(ALL, 'best', ['a'], null)).toBeNull();
  });

  it('is how its photos are put', () => {
    const rome = ALL[2];
    if (!('works' in rome)) throw new Error('by hand');
    expect(ids(inOwnOrder(rome, ITEMS.slice(1, 3)))).toBe('cb');
  });
});
