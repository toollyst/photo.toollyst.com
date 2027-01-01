import { describe, expect, it } from 'vitest';

import {
  changedSince,
  DEFAULT_EXPORT,
  type PublishedFolder,
  readPublished,
  withPublished,
} from '../../src';

const file = (path: string) => ({ path, size: 10, modified: 5 });
const folder: PublishedFolder = {
  id: 'p1',
  folder: { id: '/Users/me/Prints', name: 'Prints' },
  runs: [{ name: 'Print', settings: DEFAULT_EXPORT }],
  photos: [
    { id: 'a', at: 100, files: [file('a.jpg')] },
    { id: 'b', at: 200, files: [file('b.jpg')] },
    { id: 'gone', at: 1, files: [] },
  ],
};

describe('a folder kept up with', () => {
  it('knows the photos edited since, and passes by those no longer here', () => {
    const now = new Map([
      ['a', 100],
      ['b', 201],
      ['other', 7],
    ]);
    expect(changedSince(folder, now)).toEqual(['b']);
  });

  it('takes what was exported in its place, new ones last', () => {
    const next = withPublished(folder, [
      { id: 'c', at: 3, files: [file('c.jpg')] },
      { id: 'b', at: 201, files: [file('b.jpg')] },
    ]);
    expect(next.photos.map(({ id, at }) => [id, at])).toEqual([
      ['a', 100],
      ['b', 201],
      ['gone', 1],
      ['c', 3],
    ]);
  });

  it('reads back as it was kept, and leaves out what isn’t one', () => {
    const kept = JSON.parse(JSON.stringify([folder, { id: 'x' }, 7]));
    expect(readPublished(kept)).toEqual([folder]);
    expect(readPublished({})).toEqual([]);
  });
});
