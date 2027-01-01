import { describe, expect, test } from 'vitest';

import {
  type Collection,
  joinCollections,
  joinKeywords,
  joinPeople,
  joinStacks,
  type LibraryLists,
  listsOf,
  NO_PEOPLE,
  type TaggedFace,
} from '../../src';

const joinLists = (
  have: LibraryLists,
  come: LibraryLists,
  here: ReadonlyMap<string, string>,
): LibraryLists => ({
  collections: joinCollections(have.collections, come.collections, here),
  stacks: joinStacks(have.stacks, come.stacks, here),
  keywords: joinKeywords(have.keywords, come.keywords),
  people: joinPeople(have.people, come.people, here),
});

const nothing: LibraryLists = {
  collections: [],
  stacks: [],
  keywords: [],
  people: NO_PEOPLE,
};

/** Every photo of the other library here as itself. */
const same = (...ids: string[]) => new Map(ids.map((id) => [id, id]));

const face = (id: string, x: number, person?: string): TaggedFace => ({
  id,
  box: { x, y: 0.2, width: 0.1, height: 0.2 },
  vector: [1, 0],
  ...(person ? { person } : {}),
});

const collections = (have: Collection[], come: Collection[], here = same()) =>
  joinLists(
    { ...nothing, collections: have },
    { ...nothing, collections: come },
    here,
  ).collections;

describe('a library in an empty one', () => {
  const lists: LibraryLists = {
    collections: [
      { id: 'trip', name: 'Trip', set: true },
      { id: 'best', name: 'Best', in: 'trip', works: ['b', 'a'] },
      { id: 'five', name: 'Five stars', smart: { minRating: 5 } },
    ],
    stacks: [{ id: 's', works: ['b', 'a'], expanded: true }],
    keywords: [{ name: 'Europe' }, { name: 'Paris', parent: 'Europe' }],
    people: {
      people: [{ id: 'mina', name: 'Mina' }],
      faces: { a: [face('f', 0.1, 'mina')] },
      scanned: { a: 7 },
    },
  };

  test('is as it was', () => {
    const joined = joinLists(nothing, lists, same('a', 'b'));
    expect(joined.collections.map(({ name }) => name)).toEqual([
      'Trip',
      'Best',
      'Five stars',
    ]);
    expect(joined.collections[1]).toEqual(lists.collections[1]);
    expect(joined.stacks).toEqual(lists.stacks);
    expect(joined.keywords).toEqual(lists.keywords);
    expect(joined.people).toEqual(lists.people);
  });

  test('joined again changes nothing', () => {
    const once = joinLists(nothing, lists, same('a', 'b'));
    expect(joinLists(once, lists, same('a', 'b'))).toEqual(once);
  });

  test('a photo that is another here is that one everywhere', () => {
    const here = new Map([
      ['a', 'a2'],
      ['b', 'b'],
    ]);
    const joined = joinLists(nothing, lists, here);
    expect(joined.collections[1]).toMatchObject({ works: ['b', 'a2'] });
    expect(joined.stacks[0].works).toEqual(['b', 'a2']);
    expect(Object.keys(joined.people.faces)).toEqual(['a2']);
    expect(joined.people.scanned).toEqual({ a2: 7 });
  });
});

describe('collections joined', () => {
  test('one of the same name takes the other’s photos after its own', () => {
    const joined = collections(
      [{ id: '1', name: 'Best', works: ['x', 'a'] }],
      [{ id: '2', name: 'best', works: ['a', 'b'] }],
      same('a', 'b'),
    );
    expect(joined).toEqual([{ id: '1', name: 'Best', works: ['x', 'a', 'b'] }]);
  });

  test('in sets of the same name; the same name in another set is another', () => {
    const joined = collections(
      [
        { id: 'A', name: '2026', set: true },
        { id: 'a', name: 'Best', in: 'A', works: ['x'] },
      ],
      [
        // Ahead of the set it is in.
        { id: 'b', name: 'Best', in: 'B', works: ['y'] },
        { id: 'B', name: '2026', set: true },
        { id: 'c', name: 'Best', works: ['z'] },
      ],
      same('y', 'z'),
    );
    expect(joined).toEqual([
      { id: 'A', name: '2026', set: true },
      { id: 'a', name: 'Best', in: 'A', works: ['x', 'y'] },
      { id: 'c', name: 'Best', works: ['z'] },
    ]);
  });

  test('a smart one that finds something else stays beside it, under an id of its own', () => {
    const joined = collections(
      [{ id: '1', name: 'Good', smart: { minRating: 4 } }],
      [{ id: '1', name: 'Good', smart: { minRating: 5 } }],
    );
    expect(joined).toHaveLength(2);
    expect(joined[1].id).not.toBe('1');
  });
});

test('a stack with a photo of one here joins it, and no photo is in two', () => {
  const { stacks } = joinLists(
    {
      ...nothing,
      stacks: [
        { id: '1', works: ['a', 'b'] },
        { id: '2', works: ['c', 'd'] },
      ],
    },
    {
      ...nothing,
      stacks: [
        { id: '1', works: ['b', 'c', 'e'] },
        { id: '2', works: ['f', 'gone'] },
      ],
    },
    same('a', 'b', 'c', 'd', 'e', 'f'),
  );
  expect(stacks).toEqual([
    { id: '1', works: ['a', 'b', 'e'] },
    { id: '2', works: ['c', 'd'] },
  ]);
});

test('keywords stay where they are here, with both’s synonyms', () => {
  const { keywords } = joinLists(
    {
      ...nothing,
      keywords: [
        { name: 'Places' },
        { name: 'Paris', parent: 'Places', synonyms: ['Lutetia'] },
        { name: 'dog' },
      ],
    },
    {
      ...nothing,
      keywords: [
        { name: 'Europe' },
        { name: 'paris', parent: 'Europe', synonyms: ['파리', 'lutetia'] },
        { name: 'animals' },
        { name: 'Dog', parent: 'animals' },
      ],
    },
    same(),
  );
  expect(keywords).toEqual([
    { name: 'Places' },
    { name: 'Paris', parent: 'Places', synonyms: ['Lutetia', '파리'] },
    { name: 'dog', parent: 'animals' },
    { name: 'Europe' },
    { name: 'animals' },
  ]);
});

test('people named alike are one; names said there go on faces unnamed here', () => {
  const { people } = joinLists(
    {
      ...nothing,
      people: {
        people: [{ id: '1', name: 'Mina' }],
        faces: { a: [face('f1', 0.1), face('f2', 0.5, '1')] },
        scanned: { a: 1 },
      },
    },
    {
      ...nothing,
      people: {
        people: [
          { id: 'm', name: 'mina' },
          { id: 'j', name: 'Jun' },
        ],
        faces: {
          a: [
            face('g1', 0.12, 'j'),
            face('g2', 0.5, 'j'),
            face('g3', 0.8, 'm'),
          ],
          b: [face('h', 0.3, 'm')],
          gone: [face('x', 0.3, 'm')],
        },
        scanned: { a: 2, b: 3, gone: 4 },
      },
    },
    same('a', 'b'),
  );
  const jun = people.people.find(({ name }) => name === 'Jun')?.id;
  expect(people.people.map(({ name }) => name)).toEqual(['Mina', 'Jun']);
  expect(people.faces.a.map(({ id, person }) => [id, person])).toEqual([
    ['f1', jun],
    ['f2', '1'],
    ['g3', '1'],
  ]);
  expect(people.faces.b[0].person).toBe('1');
  expect(Object.keys(people.faces)).toEqual(['a', 'b']);
  expect(people.scanned).toEqual({ a: 1, b: 3 });
});

test('the lists about some photos: theirs alone, the sets they are in, every keyword', () => {
  const lists = listsOf(
    {
      collections: [
        { id: 'A', name: 'Years', set: true },
        { id: 'B', name: '2026', in: 'A', set: true },
        { id: 'C', name: 'Other', set: true },
        { id: 'd', name: 'Best', in: 'B', works: ['a', 'x'] },
        { id: 'e', name: 'None', in: 'C', works: ['x'] },
        { id: 'f', name: 'Smart', smart: {} as never },
      ],
      stacks: [
        { id: '1', works: ['a', 'b', 'x'] },
        { id: '2', works: ['c', 'y'] },
      ],
      keywords: [{ name: 'sea' }],
      people: {
        people: [
          { id: '1', name: 'Mina' },
          { id: '2', name: 'Jun' },
        ],
        faces: { a: [face('f', 0.1, '1')], x: [face('g', 0.1, '2')] },
        scanned: { a: 1, x: 2 },
      },
    },
    new Set(['a', 'b', 'c']),
  );
  expect(lists.collections.map(({ id }) => id)).toEqual(['A', 'B', 'd']);
  expect(lists.collections[2]).toMatchObject({ works: ['a'] });
  expect(lists.stacks).toEqual([{ id: '1', works: ['a', 'b'] }]);
  expect(lists.keywords).toEqual([{ name: 'sea' }]);
  expect(lists.people.people).toEqual([{ id: '1', name: 'Mina' }]);
  expect(Object.keys(lists.people.faces)).toEqual(['a']);
  expect(lists.people.scanned).toEqual({ a: 1 });
});
