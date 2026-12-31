import { describe, expect, it } from 'vitest';

import {
  autoStack,
  expandStack,
  type LibraryItem,
  leaveStacks,
  moveToTop,
  NO_INFO,
  type PhotoStack,
  readStacks,
  stackedItems,
  stackWorks,
  unstack,
} from '../../src';

/** A photo taken `seconds` after 18:35:00, or with no time. */
const shot = (id: string, seconds: number | null): LibraryItem => ({
  id,
  name: `${id}.jpg`,
  createdAt: 0,
  updatedAt: 0,
  edited: false,
  info: NO_INFO,
  file:
    seconds === null
      ? null
      : {
          taken: new Date(Date.UTC(2026, 8, 29, 18, 35, seconds))
            .toISOString()
            .slice(0, 19),
        },
});

describe('stacks', () => {
  it('group photos under the first, join a stack one of them is in, and come apart', () => {
    const first = stackWorks([], ['b', 'a'], 's1');
    expect(first?.stacks).toEqual([{ id: 's1', works: ['b', 'a'] }]);
    const joined = stackWorks(first?.stacks ?? [], ['c', 'a'], 's2');
    expect(joined?.stacks).toEqual([{ id: 's2', works: ['c', 'a', 'b'] }]);
    expect(stackWorks([], ['a'])).toBeNull();
    expect(stackWorks([], ['a', 'a'])).toBeNull();

    const stacks = joined?.stacks ?? [];
    expect(moveToTop(stacks, 'b')?.[0].works).toEqual(['b', 'c', 'a']);
    expect(moveToTop(stacks, 'x')).toBeNull();
    // One left is no stack.
    expect(leaveStacks(stacks, ['a'])).toEqual([
      { id: 's2', works: ['c', 'b'] },
    ]);
    expect(leaveStacks(stacks, ['a', 'b'])).toEqual([]);
    expect(unstack(stacks, 's2')).toEqual([]);
    expect(unstack(stacks, 'nope')).toBeNull();
  });

  it('stack by capture time: each within the gap of the one before', () => {
    const items = [
      shot('d', 100),
      shot('a', 0),
      shot('b', 4),
      shot('c', 9),
      shot('e', 103),
      shot('lone', 500),
      shot('undated', null),
      shot('kept', 1),
    ];
    const kept: PhotoStack[] = [{ id: 'old', works: ['kept', 'x'] }];
    let n = 0;
    const { stacks, made } = autoStack(kept, items, 5, () => `auto-${++n}`);
    expect(made).toEqual(['auto-1', 'auto-2']);
    expect(stacks).toEqual([
      { id: 'old', works: ['kept', 'x'] },
      { id: 'auto-1', works: ['a', 'b', 'c'] },
      { id: 'auto-2', works: ['d', 'e'] },
    ]);
    expect(autoStack([], items, 0).made).toEqual([]);
  });

  it('show a closed stack as its top, an open one whole, as the grid lists them', () => {
    const items = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
    const stacks: PhotoStack[] = [{ id: 's', works: ['c', 'a', 'b'] }];
    expect(stackedItems(items, stacks)).toEqual([
      { id: 'c', stack: { id: 's', count: 3, top: true } },
      { id: 'd' },
    ]);
    // The top filtered out: the next of it stands in.
    expect(stackedItems([{ id: 'a' }, { id: 'b' }], stacks)).toEqual([
      { id: 'a', stack: { id: 's', count: 3, top: false } },
    ]);
    const open = expandStack(stacks, 's', true) ?? [];
    expect(stackedItems(items, open).map((each) => each.id)).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
    expect(expandStack(open, 's', false)).toEqual(stacks);
  });

  it('read back as kept, a photo in one stack only', () => {
    expect(
      readStacks([
        { id: 's', works: ['a', 'b', 3], expanded: true },
        { id: 's', works: ['c', 'd'] },
        { id: 't', works: ['b', 'c'] },
        { id: 'u', works: ['e'] },
        'x',
      ]),
    ).toEqual([{ id: 's', works: ['a', 'b'], expanded: true }]);
    expect(readStacks(null)).toEqual([]);
  });
});
