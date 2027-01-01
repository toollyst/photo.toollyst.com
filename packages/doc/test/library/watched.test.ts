import { describe, expect, it } from 'vitest';

import {
  type ArrivingFile,
  arrivalsIn,
  readWatched,
  WATCH_SETTINGS,
  WHOLE_MS,
} from '../../src';

const NOW = 1_800_000_000_000;
const none = new Map<string, ArrivingFile>();

describe('what comes into a watched folder', () => {
  it('waits until a file stays as it is', () => {
    const look = (size: number, now: number, arriving = none) =>
      arrivalsIn({
        files: [{ path: 'a.raf', size, modified: now }],
        seen: new Set(),
        arriving,
        now,
      });
    const first = look(1000, NOW);
    expect(first.ready).toEqual([]);
    // It grew: the wait begins again.
    const second = look(5000, NOW + 500, first.arriving);
    expect(second.ready).toEqual([]);
    const at = NOW + 500;
    const still = {
      files: [{ path: 'a.raf', size: 5000, modified: at }],
      seen: new Set<string>(),
    };
    const third = arrivalsIn({
      ...still,
      arriving: second.arriving,
      now: at + WHOLE_MS - 1,
    });
    expect(third.ready).toEqual([]);
    const last = arrivalsIn({
      ...still,
      arriving: third.arriving,
      now: at + WHOLE_MS,
    });
    expect(last.ready).toEqual(['a.raf']);
    expect(last.arriving.size).toBe(0);
  });

  it('takes one moved there whole at once, and an empty one never', () => {
    const { ready, arriving } = arrivalsIn({
      files: [
        { path: 'old.jpg', size: 10, modified: NOW - 86_400_000 },
        { path: 'empty.jpg', size: 0, modified: NOW - 86_400_000 },
      ],
      seen: new Set(),
      arriving: none,
      now: NOW,
    });
    expect(ready).toEqual(['old.jpg']);
    expect([...arriving.keys()]).toEqual(['empty.jpg']);
  });

  it('passes by what was seen, until its file is gone', () => {
    const files = [{ path: 'a.jpg', size: 1, modified: 0 }];
    const seen = new Set(['a.jpg', 'day 1/b.jpg']);
    const look = arrivalsIn({ files, seen, arriving: none, now: NOW });
    expect(look.ready).toEqual([]);
    expect(look.left).toEqual(['day 1/b.jpg']);
    // All of it gone at once is a disk that is out.
    expect(
      arrivalsIn({ files: [], seen, arriving: none, now: NOW }).left,
    ).toEqual([]);
  });
});

it('reads the folders kept, leaving out what isn’t one', () => {
  expect(
    readWatched([
      { id: '1', folder: { id: '/inbox', name: 'inbox' }, seen: ['a.jpg', 3] },
      { id: '2' },
      null,
    ]),
  ).toEqual([
    {
      ...WATCH_SETTINGS,
      id: '1',
      folder: { id: '/inbox', name: 'inbox' },
      seen: ['a.jpg'],
    },
  ]);
  expect(readWatched({})).toEqual([]);
});
