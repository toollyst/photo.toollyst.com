import { describe, expect, it } from 'vitest';

import {
  asBefore,
  broughtBack,
  goneTo,
  type History,
  leftOn,
  NO_HISTORY,
  putBack,
  wayOf,
  wentTo,
  withEdit,
  withoutEdits,
} from '../../src';

const entry = (id: string) => ({ id });

const done = (history: History, ...ids: string[]) =>
  ids.reduce((all, id) => withEdit(all, entry(id)), history);
const back = (history: History, times: number) =>
  goneTo(history, history.undo.at(-1 - times)?.id ?? null) as History;
const ids = (history: History) => ({
  done: history.undo.map(({ id }) => id).join(''),
  undone: [...history.redo]
    .reverse()
    .map(({ id }) => id)
    .join(''),
  left: history.left.map(({ after, entries }) => [
    after,
    entries.map(({ id }) => id).join(''),
  ]),
});

describe('going back and doing something else', () => {
  it('leaves what came after where it was, to bring back', () => {
    const undone = back(done(NO_HISTORY, 'a', 'b', 'c', 'd'), 2);
    expect(ids(undone)).toEqual({ done: 'ab', undone: 'cd', left: [] });
    const other = done(undone, 'x');
    expect(ids(other)).toEqual({
      done: 'abx',
      undone: '',
      left: [['b', 'cd']],
    });
    const again = broughtBack(other, other.left[0].id) as History;
    expect(ids(again)).toEqual({
      done: 'abcd',
      undone: '',
      left: [['b', 'x']],
    });
  });

  it('keeps every one left there: a slip undone and done another way doesn’t push the forty out', () => {
    const forty = Array.from({ length: 40 }, (_, n) => `f${n}`);
    let history = back(done(NO_HISTORY, 'a', ...forty), 40);
    history = done(history, 'slip');
    history = done(back(history, 1), 'other');
    expect(leftOn(history, 'a').map(({ entries }) => entries.length)).toEqual([
      1, 40,
    ]);
    const kept = leftOn(history, 'a')[1];
    const again = broughtBack(history, kept.id) as History;
    expect(again.undo).toHaveLength(41);
    expect(
      leftOn(again, 'a').map(({ entries }) => entries.map(({ id }) => id)),
    ).toEqual([['other'], ['slip']]);
  });

  it('gives what was left on what is left once that is back', () => {
    // a b(c d) x, then from x undone: y in its place on b.
    let history = done(back(done(NO_HISTORY, 'a', 'b', 'c'), 1), 'x', 'y');
    history = done(back(history, 1), 'z');
    // y hangs on x; back on c's way, x and what hangs on it are left.
    const c = leftOn(history, 'b')[0];
    history = broughtBack(history, c.id) as History;
    expect(ids(history).done).toBe('abc');
    expect(leftOn(history, 'x').map(({ entries }) => entries[0].id)).toEqual([
      'y',
    ]);
    expect(broughtBack(history, leftOn(history, 'x')[0].id)).toBeNull();
    history = broughtBack(history, leftOn(history, 'b')[0].id) as History;
    expect(ids(history).done).toBe('abxz');
    expect(broughtBack(history, leftOn(history, 'x')[0].id)).not.toBeNull();
  });

  it('leaves from the very start too', () => {
    const start = goneTo(done(NO_HISTORY, 'a', 'b'), null) as History;
    const other = done(start, 'x');
    expect(ids(other).left).toEqual([[null, 'ab']]);
    expect(ids(broughtBack(other, other.left[0].id) as History).done).toBe(
      'ab',
    );
  });

  it('is as it was when the edit came to nothing', () => {
    const undone = back(done(NO_HISTORY, 'a', 'b', 'c'), 1);
    const other = done(undone, 'x');
    const without = asBefore({ ...other, undo: undone.undo }, 'x');
    expect(ids(without)).toEqual(ids(undone));
  });
});

describe('how much is kept', () => {
  const many = (count: number, name: string) =>
    Array.from({ length: count }, (_, n) => `${name}${n}`);

  it('is all of it: there is no count at which edits go', () => {
    let history = done(NO_HISTORY, ...many(1500, 'a'));
    history = done(back(history, 1400), ...many(1500, 'b'));
    expect(history.undo).toHaveLength(1600);
    expect(history.left[0].entries).toHaveLength(1400);
    expect(history.cut).toBe(false);
  });

  it('lets go of what can’t be gone back to any more, and what hangs on it', () => {
    const start = done(back(done(NO_HISTORY, 'a', 'b'), 1), 'x', 'y', 'z');
    const history = back(done(back(done(start, 'q'), 1), 'r', 's', 't'), 2);
    const only = (name: string) =>
      withoutEdits(history, ({ id }) => id === name);
    // An early one: from there on, but nothing left before it.
    expect(ids(only('x'))).toEqual({
      done: 'yzr',
      undone: 'st',
      left: [['z', 'q']],
    });
    expect(only('x').cut).toBe(true);
    // One undone: as far as it.
    expect(ids(only('t'))).toEqual({ ...ids(history), undone: 's' });
    expect(only('t').cut).toBe(false);
    // One left beside: it alone.
    expect(ids(only('b')).left).toEqual([['z', 'q']]);
    expect(only('nowhere')).toBe(history);
  });

  it('is there again under what was done since it was let go', () => {
    const before = back(done(NO_HISTORY, 'a', 'b', 'c'), 1);
    const empty = { ...NO_HISTORY, cut: true };
    expect(ids(putBack(before, empty))).toEqual(ids(before));
    const since = done(goneTo(done(empty, 'x'), null) as History, 'y', 'z');
    const both = putBack(before, back(since, 1));
    expect(ids(both)).toEqual({
      done: 'aby',
      undone: 'z',
      left: [
        ['b', 'c'],
        ['b', 'x'],
      ],
    });
    expect(both.cut).toBe(false);
  });
});

describe('telling a step of the history from an edit', () => {
  it('knows Undo, Redo, a step of many and what is brought back', () => {
    const all = done(NO_HISTORY, 'a', 'b', 'c', 'd');
    const far = back(all, 3);
    const other = done(far, 'x');
    expect(wentTo(all, back(all, 1))).toBe(true);
    expect(wentTo(all, far)).toBe(true);
    expect(wentTo(all, goneTo(all, null) as History)).toBe(true);
    expect(wentTo(far, all)).toBe(true);
    expect(wentTo(other, broughtBack(other, other.left[0].id) as History)).toBe(
      true,
    );
    expect(wentTo(far, other)).toBe(false);
    expect(wentTo(all, all)).toBe(false);
    // An edit taken back without a trace is no step of it.
    expect(wentTo(other, { ...other, undo: far.undo })).toBe(false);
    expect(goneTo(all, 'd')).toBeNull();
    expect(goneTo(all, 'nowhere')).toBeNull();
    expect(wayOf(far).map(({ id }) => id)).toEqual(['a', 'b', 'c', 'd']);
  });
});
