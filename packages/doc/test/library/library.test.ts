import { describe, expect, it } from 'vitest';

import {
  addCollection,
  type Collection,
  captureTimes,
  changeInfo,
  collectionItems,
  collectWorks,
  filterItems,
  isEmptyInfo,
  type LibraryItem,
  matchesFilter,
  NO_INFO,
  readCollections,
  readFilter,
  readInfo,
  removeCollection,
  renameCollection,
  setSmartFilter,
  shownText,
  takenAt,
  takenOf,
  withoutWorks,
} from '../../src';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 9, 19, 12);

const item = (
  id: string,
  more: Partial<Omit<LibraryItem, 'info'>> & {
    info?: Partial<LibraryItem['info']>;
  } = {},
): LibraryItem => ({
  id,
  name: `${id}.jpg`,
  createdAt: NOW - 10 * DAY,
  updatedAt: NOW - DAY,
  edited: true,
  file: null,
  ...more,
  info: { ...NO_INFO, ...more.info },
});

const ITEMS: LibraryItem[] = [
  item('beach', {
    info: { rating: 5, flag: 'pick', label: 'red', keywords: ['Sea', 'Sun'] },
    file: {
      camera: 'FUJIFILM X-T5',
      lens: 'XF23mmF1.4 R LM WR',
      taken: '2026-08-01T10:00:00',
      keywords: ['holiday'],
    },
  }),
  item('city', {
    info: { rating: 3, label: 'blue', title: 'Night lights' },
    updatedAt: NOW - 20 * DAY,
    file: { camera: 'Apple iPhone 17 Pro', taken: '2026-09-10T22:00:00' },
  }),
  item('blurry', { info: { rating: 1, flag: 'reject' }, edited: false }),
  item('menu', { name: 'Spring menu' }),
];

const ids = (items: LibraryItem[]) => items.map((each) => each.id);

describe('what the person says about a photo', () => {
  it('reads back as written, and anything else as nothing said', () => {
    const info = changeInfo(NO_INFO, {
      rating: 4,
      flag: 'pick',
      label: 'green',
      keywords: ['sea', ' Sea ', 'sunset'],
      title: '  Golden  hour ',
      caption: 'Line one\nline two',
      creator: 'Sangwon',
      copyright: '© 2026 Sangwon',
    });
    expect(info).toEqual({
      rating: 4,
      flag: 'pick',
      label: 'green',
      keywords: ['sea', 'sunset'],
      title: 'Golden hour',
      caption: 'Line one\nline two',
      creator: 'Sangwon',
      copyright: '© 2026 Sangwon',
    });
    expect(readInfo(JSON.parse(JSON.stringify(info)))).toEqual(info);
    expect(readInfo(undefined)).toEqual(NO_INFO);
    expect(
      readInfo({ rating: 9, flag: 'maybe', label: 'pink', keywords: 'x' }),
    ).toEqual({ ...NO_INFO, rating: 5 });
    expect(isEmptyInfo(readInfo({}))).toBe(true);
  });

  it('changes only what is given, adds and takes keywords ignoring case', () => {
    const before = changeInfo(NO_INFO, {
      rating: 3,
      keywords: ['Sea', 'Sun'],
      title: 'Beach',
    });
    const after = changeInfo(before, {
      flag: 'reject',
      addKeywords: ['sun', 'Sand'],
      removeKeywords: ['SEA'],
      title: '',
    });
    expect(after).toEqual({
      ...before,
      flag: 'reject',
      keywords: ['Sun', 'Sand'],
      title: null,
    });
    expect(changeInfo(after, { rating: 0, flag: null }).rating).toBe(0);
  });

  it('shows the person’s title over the file’s', () => {
    expect(
      shownText(
        { ...NO_INFO, title: 'Mine' },
        { title: 'Camera’s', copyright: 'Agency' },
      ),
    ).toEqual({ title: 'Mine', copyright: 'Agency' });
  });

  it('reads when a file says it was taken', () => {
    expect(takenAt({ taken: '2026-08-01T10:00:00' })).toBe(
      Date.UTC(2026, 7, 1, 10),
    );
    expect(takenAt({})).toBeNull();
    expect(takenAt(null)).toBeNull();
  });
});

describe('finding photos', () => {
  it('finds all with no rule', () => {
    expect(ids(filterItems(ITEMS, {}, NOW))).toEqual(ids(ITEMS));
  });

  it('by stars, flag and label', () => {
    expect(ids(filterItems(ITEMS, { minRating: 3 }, NOW))).toEqual([
      'beach',
      'city',
    ]);
    expect(ids(filterItems(ITEMS, { maxRating: 1 }, NOW))).toEqual([
      'blurry',
      'menu',
    ]);
    expect(ids(filterItems(ITEMS, { flags: ['none'] }, NOW))).toEqual([
      'city',
      'menu',
    ]);
    expect(ids(filterItems(ITEMS, { flags: ['pick', 'reject'] }, NOW))).toEqual(
      ['beach', 'blurry'],
    );
    expect(ids(filterItems(ITEMS, { labels: ['blue', 'none'] }, NOW))).toEqual([
      'city',
      'blurry',
      'menu',
    ]);
  });

  it('by keywords, its own or its file’s, every one', () => {
    expect(ids(filterItems(ITEMS, { keywords: ['sea'] }, NOW))).toEqual([
      'beach',
    ]);
    expect(
      ids(filterItems(ITEMS, { keywords: ['SEA', 'holiday'] }, NOW)),
    ).toEqual(['beach']);
    expect(ids(filterItems(ITEMS, { keywords: ['sea', 'city'] }, NOW))).toEqual(
      [],
    );
  });

  it('by words in its name, title or keywords, and by camera', () => {
    expect(ids(filterItems(ITEMS, { text: 'night' }, NOW))).toEqual(['city']);
    expect(ids(filterItems(ITEMS, { text: 'spring MENU' }, NOW))).toEqual([
      'menu',
    ]);
    expect(ids(filterItems(ITEMS, { camera: 'fujifilm 23mm' }, NOW))).toEqual([
      'beach',
    ]);
  });

  it('by whether anything is done to it', () => {
    expect(ids(filterItems(ITEMS, { edited: false }, NOW))).toEqual(['blurry']);
  });

  it('by when it was edited and taken', () => {
    expect(
      ids(filterItems(ITEMS, { editedWithinDays: 7 }, NOW)).includes('city'),
    ).toBe(false);
    expect(ids(filterItems(ITEMS, { editedTo: NOW - 15 * DAY }, NOW))).toEqual([
      'city',
    ]);
    expect(
      ids(
        filterItems(
          ITEMS,
          {
            takenFrom: Date.UTC(2026, 8, 1),
            takenTo: Date.UTC(2026, 8, 30),
          },
          NOW,
        ),
      ),
    ).toEqual(['city']);
  });

  it('every rule, or any one', () => {
    const rules = { minRating: 5, labels: ['blue' as const] };
    expect(ids(filterItems(ITEMS, rules, NOW))).toEqual([]);
    expect(ids(filterItems(ITEMS, { ...rules, match: 'any' }, NOW))).toEqual([
      'beach',
      'city',
    ]);
    expect(matchesFilter(ITEMS[3], { match: 'any' }, NOW)).toBe(true);
  });

  it('keeps a filter as written, leaving out what isn’t a rule', () => {
    const filter = {
      match: 'any' as const,
      minRating: 2,
      flags: ['pick' as const],
      labels: ['red' as const],
      keywords: ['sea'],
      edited: true,
      text: 'beach',
      camera: 'fuji',
      takenFrom: 1,
    };
    expect(readFilter(JSON.parse(JSON.stringify(filter)))).toEqual(filter);
    expect(
      readFilter({ minRating: 'x', flags: ['maybe', 'none'], color: 'red' }),
    ).toEqual({ flags: ['none'] });
  });
});

describe('collections', () => {
  const start = (): Collection[] => {
    const made = addCollection([], 'Portfolio', { works: ['beach'] }, 'c1');
    return addCollection(
      made.collections,
      'Five stars',
      { smart: { minRating: 5 } },
      'c2',
    ).collections;
  };

  it('chosen by hand, or smart with a filter', () => {
    const collections = start();
    expect(collections).toEqual([
      { id: 'c1', name: 'Portfolio', works: ['beach'] },
      { id: 'c2', name: 'Five stars', smart: { minRating: 5 } },
    ]);
    expect(ids(collectionItems(collections[0], ITEMS, NOW))).toEqual(['beach']);
    expect(ids(collectionItems(collections[1], ITEMS, NOW))).toEqual(['beach']);
    expect(readCollections(JSON.parse(JSON.stringify(collections)))).toEqual(
      collections,
    );
  });

  it('take photos in and out; a smart one’s filter decides instead', () => {
    const collections = start();
    const added = collectWorks(collections, 'c1', ['city', 'beach']);
    expect(added?.[0]).toEqual({
      id: 'c1',
      name: 'Portfolio',
      works: ['beach', 'city'],
    });
    expect(collectWorks(added ?? [], 'c1', ['beach'], true)?.[0]).toMatchObject(
      { works: ['city'] },
    );
    expect(collectWorks(collections, 'c2', ['city'])).toBeNull();
    expect(collectWorks(collections, 'nope', ['city'])).toBeNull();
    expect(
      setSmartFilter(collections, 'c2', { labels: ['blue'] })?.[1],
    ).toEqual({ id: 'c2', name: 'Five stars', smart: { labels: ['blue'] } });
    expect(setSmartFilter(collections, 'c1', {})).toBeNull();
  });

  it('are renamed and removed, and forgotten photos leave them', () => {
    const collections = start();
    expect(renameCollection(collections, 'c1', '  Best  ')?.[0].name).toBe(
      'Best',
    );
    expect(removeCollection(collections, 'c2')).toEqual([collections[0]]);
    expect(removeCollection(collections, 'nope')).toBeNull();
    expect(withoutWorks(collections, ['beach'])[0]).toMatchObject({
      works: [],
    });
  });

  it('read damaged ones as nothing', () => {
    expect(readCollections('x')).toEqual([]);
    expect(
      readCollections([
        { id: 'a', name: 'A', works: ['x', 'x', 3] },
        { id: 'a', name: 'Again', works: [] },
        { name: 'No id', works: [] },
        { id: 'b', name: 'B' },
      ]),
    ).toEqual([{ id: 'a', name: 'A', works: ['x'] }]);
  });
});

describe('Edit Capture Time', () => {
  const shots = [
    item('a', { file: { taken: '2026-08-01T10:00:00' } }),
    item('b', { file: { taken: '2026-08-01T10:05:30' } }),
    item('c'),
  ];

  it('sets the first photo’s time and moves the others by as much', () => {
    const times = captureTimes(shots, { to: '2026-08-01T19:00:00' });
    expect(Object.fromEntries(times)).toEqual({
      a: '2026-08-01T19:00:00',
      b: '2026-08-01T19:05:30',
      // A photo with no time takes the time given.
      c: '2026-08-01T19:00:00',
    });
    expect(captureTimes(shots, { to: 'tomorrow' }).size).toBe(0);
  });

  it('shifts every time by a time zone, across midnight', () => {
    const times = captureTimes(shots, { shift: -11 * 60 });
    expect(Object.fromEntries(times)).toEqual({
      a: '2026-07-31T23:00:00',
      b: '2026-07-31T23:05:30',
    });
  });

  it('the person’s time is the one finding and naming read, until reverted', () => {
    const info = changeInfo(NO_INFO, { taken: '2026-08-02T08:00:00' });
    expect(info.taken).toBe('2026-08-02T08:00:00');
    const moved = item('a', {
      info,
      file: { taken: '2026-08-01T10:00:00' },
    });
    expect(takenOf(moved.info, moved.file)).toBe(Date.UTC(2026, 7, 2, 8));
    expect(
      filterItems([moved], { takenFrom: Date.UTC(2026, 7, 2) }, NOW),
    ).toHaveLength(1);
    expect(Object.fromEntries(captureTimes([moved], { revert: true }))).toEqual(
      {
        a: null,
      },
    );
    expect(changeInfo(info, { taken: null })).not.toHaveProperty('taken');
    // Only a camera's own form is kept.
    expect(readInfo({ taken: '2026-08-02' })).not.toHaveProperty('taken');
  });
});
