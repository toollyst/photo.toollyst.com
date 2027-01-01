import { describe, expect, test } from 'vitest';

import {
  broaderKeywords,
  exportedKeywords,
  filterItems,
  type KeywordEntry,
  keepKeywordSet,
  keywordEntry,
  keywordPath,
  type LibraryItem,
  NO_INFO,
  readKeywordFile,
  readKeywordList,
  readKeywordSets,
  removeKeyword,
  renameKeywordIn,
  setKeyword,
  writeKeywordFile,
} from '../../src';

const put = (
  list: KeywordEntry[],
  name: string,
  change: Parameters<typeof setKeyword>[2],
) => {
  const next = setKeyword(list, name, change);
  if (!next) throw new Error(`nothing changed for ${name}`);
  return next;
};

/** Places › Europe › Paris, with a synonym and a private one. */
const PLACES = (() => {
  let list = put([], 'Paris', {
    parent: 'Europe',
    synonyms: ['City of Light'],
  });
  list = put(list, 'Europe', { parent: 'Places' });
  list = put(list, 'Family', { private: true });
  list = put(list, 'Mom', { parent: 'Family' });
  return list;
})();

describe('the Keyword List', () => {
  test('puts keywords under others, a missing parent made at the top', () => {
    expect(PLACES).toEqual([
      { name: 'Paris', parent: 'Europe', synonyms: ['City of Light'] },
      { name: 'Europe', parent: 'Places' },
      { name: 'Places' },
      { name: 'Family', private: true },
      { name: 'Mom', parent: 'Family' },
    ]);
    expect(keywordPath(PLACES, 'paris')).toEqual(['Places', 'Europe', 'Paris']);
    // A word not in the list is only itself.
    expect(keywordPath(PLACES, 'Beach')).toEqual(['Beach']);
  });

  test('never puts a keyword under itself or what is under it', () => {
    expect(setKeyword(PLACES, 'Places', { parent: 'Paris' })).toBe(null);
    expect(setKeyword(PLACES, 'Europe', { parent: 'europe' })).toBe(null);
    // The same again changes nothing.
    expect(setKeyword(PLACES, 'Europe', { parent: 'Places' })).toBe(null);
    // A loop in a file read back is broken: the one that loops goes to the top.
    expect(
      readKeywordList([
        { name: 'A', parent: 'B' },
        { name: 'B', parent: 'A' },
        { name: 'a' },
        { name: '' },
        7,
      ]),
    ).toEqual([{ name: 'A' }, { name: 'B', parent: 'A' }]);
  });

  test('renames one, its children following; removing one lifts its children', () => {
    const renamed = put(PLACES, 'Europe', { rename: 'EU' });
    expect(keywordPath(renamed, 'Paris')).toEqual(['Places', 'EU', 'Paris']);
    expect(setKeyword(PLACES, 'Europe', { rename: 'paris' })).toBe(null);
    const removed = removeKeyword(PLACES, 'Europe');
    expect(removed && keywordPath(removed, 'Paris')).toEqual([
      'Places',
      'Paris',
    ]);
    expect(removeKeyword(PLACES, 'Nowhere')).toBe(null);
    expect(renameKeywordIn(['beach', 'Europe'], 'europe', 'EU')).toEqual([
      'beach',
      'EU',
    ]);
    expect(renameKeywordIn(['beach'], 'Europe', 'EU')).toBe(null);
  });

  test('a photo is found by what its keywords are under and their synonyms', () => {
    const item = (id: string, keywords: string[]): LibraryItem => ({
      id,
      name: id,
      createdAt: 0,
      updatedAt: 0,
      edited: false,
      info: { ...NO_INFO, keywords },
      file: null,
      broader: broaderKeywords(PLACES, keywords),
    });
    const items = [item('paris', ['Paris']), item('beach', ['Beach'])];
    expect(items[0].broader).toEqual(['Places', 'Europe', 'City of Light']);
    const found = (keywords: string[]) =>
      filterItems(items, { keywords }, 0).map((each) => each.id);
    expect(found(['Europe'])).toEqual(['paris']);
    expect(found(['city of light'])).toEqual(['paris']);
    expect(found(['Beach'])).toEqual(['beach']);
  });

  test('an export says the parents and synonyms, and the paths, but nothing private', () => {
    expect(exportedKeywords(PLACES, ['Paris', 'Mom', 'Beach'])).toEqual({
      subjects: ['Places', 'Europe', 'Paris', 'City of Light', 'Beach'],
      paths: ['Places|Europe|Paris'],
    });
  });
});

describe('a keyword file, Lightroom’s', () => {
  const FILE = [
    'Animals',
    '\tBirds',
    '\t\t{Aves}',
    '\t\tHeron',
    '\t[Pets]',
    '\t\tRex',
    'Places',
    '\tEurope',
    '\t\tParis',
    '\t\t\t{Ville Lumière}',
    '\t\t\t{파리}',
    '',
  ].join('\n');

  test('comes in and goes out to the letter', () => {
    const read = readKeywordFile(FILE);
    expect(read?.added).toBe(8);
    expect(read?.again).toEqual([]);
    expect(writeKeywordFile(read?.list ?? [])).toBe(FILE);
    expect(keywordPath(read?.list ?? [], 'paris')).toEqual([
      'Places',
      'Europe',
      'Paris',
    ]);
    expect(keywordEntry(read?.list ?? [], 'Pets')?.private).toBe(true);
  });

  test('adds to a list what it hasn’t, where the list has the rest', () => {
    const list = [{ name: 'Birds' }, { name: 'Heron', parent: 'Birds' }];
    const read = readKeywordFile(FILE.replaceAll('\n', '\r\n'), list);
    expect(read?.added).toBe(6);
    expect(keywordPath(read?.list ?? [], 'Heron')).toEqual(['Birds', 'Heron']);
    expect(keywordEntry(read?.list ?? [], 'birds')?.synonyms).toEqual(['Aves']);
  });

  test('says which keywords it has in two places', () => {
    const read = readKeywordFile('France\n\tParis\nTexas\n\tParis\n\t\tMall');
    expect(read?.again).toEqual(['Paris']);
    expect(keywordPath(read?.list ?? [], 'Mall')).toEqual([
      'France',
      'Paris',
      'Mall',
    ]);
  });

  test('a file with no keyword in it is none', () => {
    expect(readKeywordFile('\n \n')).toBeNull();
  });
});

describe('keyword sets', () => {
  test('keep nine keywords by a name, and are changed and taken away by it', () => {
    const many = Array.from({ length: 12 }, (_, i) => `k${i}`);
    const one = keepKeywordSet([], ' Wedding ', many);
    expect(one).toEqual([{ name: 'Wedding', keywords: many.slice(0, 9) }]);
    const two = keepKeywordSet(one, 'wedding', ['Bride', 'bride', 'Rings']);
    expect(two).toEqual([{ name: 'wedding', keywords: ['Bride', 'Rings'] }]);
    expect(keepKeywordSet(two, 'Wedding', [])).toEqual([]);
    expect(readKeywordSets(JSON.parse(JSON.stringify(two)))).toEqual(two);
    expect(readKeywordSets([{ name: 'x' }, 3, { keywords: [] }])).toEqual([]);
  });
});
