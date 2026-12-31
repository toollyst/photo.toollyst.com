import { describe, expect, it } from 'vitest';

import {
  broughtBack,
  type DrawnWith,
  goneTo,
  type History,
  HistoryLog,
  NO_HISTORY,
  withEdit,
} from '../../src';

type Step = { id: string; values: Record<string, unknown> };
type Doc = { steps: Step[]; groups: object; selection: unknown };
type Entry = {
  id: string;
  label: string;
  at: number;
  before: Doc;
  after: Doc;
  key?: string;
  note?: unknown;
};

/** Goes through all of it, and how often it stopped on the way. */
function all<T>(run: Generator<void, T>): { value: T; stops: number } {
  let stops = 0;
  for (;;) {
    const { done, value } = run.next();
    if (done) return { value, stops };
    stops++;
  }
}
const read = (text: string) => all(HistoryLog.read<Entry>(text)).value;

const LONG = 'M 0 0 '.repeat(200);
const start: Doc = {
  steps: Array.from({ length: 40 }, (_, n) => ({
    id: `s${n}`,
    values: {
      exposure: 0,
      ...Object.fromEntries(
        Array.from({ length: 40 }, (_, k) => [`value${k}`, k / 40]),
      ),
      path: n ? 'short' : LONG,
      strokes: [{ points: Array.from({ length: 60 }, (_, i) => i / 60) }],
      at: { x: 0.5, y: null },
    },
  })),
  groups: {},
  selection: { kind: 'source' },
};

/** The document with one value of one step another: every other part the same object. */
const changed = (from: Doc, step: number, exposure: number): Doc => ({
  ...from,
  steps: from.steps.map((each, n) =>
    n === step ? { ...each, values: { ...each.values, exposure } } : each,
  ),
});

let made = 0;
const edit = (history: History<Entry>, step: number, exposure: number) => {
  const before = history.undo.at(-1)?.after ?? start;
  return withEdit(history, {
    id: `e${made++}`,
    label: 'Exposure',
    at: made,
    before,
    after: changed(before, step, exposure),
  });
};
const edits = (history: History<Entry>, count: number) => {
  let next = history;
  for (let n = 0; n < count; n++) next = edit(next, n % 40, n + 1);
  return next;
};
const back = (history: History<Entry>, times: number) =>
  goneTo(history, history.undo.at(-1 - times)?.id ?? null) as History<Entry>;

describe('a history kept as a log', () => {
  it('reads as it was: what was undone and left, and what is shared the same again', () => {
    const log = new HistoryLog<Entry>();
    let history = edits(NO_HISTORY, 60);
    let text = all(log.write(history)).value;
    history = edits(back(history, 40), 3);
    text += all(log.write(history)).value;
    history = back(history, 2);
    text += all(log.write(history)).value;
    history = broughtBack(history, history.left[0].id) ?? history;
    text += all(log.write(history)).value;

    const kept = read(text);
    expect(kept.history).toEqual(history);
    const { undo } = kept.history;
    expect(undo[4].after).toBe(undo[5].before);
    expect(undo[4].after.steps[20]).toBe(undo[5].after.steps[20]);
    expect(undo[4].after.steps[0].values.path).toBe(LONG);
    expect(all((kept.log as HistoryLog<Entry>).write(kept.history)).value).toBe(
      '',
    );
  });

  it('takes a little for each edit, and one more only what it changed', () => {
    const log = new HistoryLog<Entry>();
    const history = edits(NO_HISTORY, 1000);
    const { value: text, stops } = all(log.write(history));
    const document = JSON.stringify(start).length;
    expect(text.length).toBeLessThan(document + 1000 * 420);
    expect(text.length).toBeLessThan((document * 1000) / 100);
    // Nothing waits for all of it at once.
    expect(stops).toBeGreaterThan(5);
    const more = all(log.write(edit(history, 3, -1))).value;
    expect(more.length).toBeLessThan(420);
  });

  it('goes on from what was read as if it had never closed', () => {
    const log = new HistoryLog<Entry>();
    const history = edits(NO_HISTORY, 50);
    const text = all(log.write(history)).value;
    const kept = read(text);
    const next = edit(kept.history, 7, 0.5);
    const more = all((kept.log as HistoryLog<Entry>).write(next)).value;
    expect(more.length).toBeLessThan(420);
    expect(read(text + more).history).toEqual(next);
  });

  it('has the last of an edit more merged into, and tells when most of it is of no use', () => {
    const log = new HistoryLog<Entry>();
    let history = edits(NO_HISTORY, 3);
    let text = all(log.write(history)).value;
    expect(log.isStale(history)).toBe(false);
    for (let n = 0; n < 250; n++) {
      const last = history.undo.at(-1) as Entry;
      history = {
        ...history,
        undo: [
          ...history.undo.slice(0, -1),
          { ...last, after: changed(last.after, 5, n) },
        ],
      };
      text += all(log.write(history)).value;
    }
    expect(read(text).history).toEqual(history);
    expect(log.isStale(history)).toBe(true);
  });

  it('keeps what models had answered for each of its documents', () => {
    const log = new HistoryLog<Entry>();
    const history = edits(NO_HISTORY, 4);
    const drawn = new Map<Doc, DrawnWith>([
      [history.undo[1].after, [['s1', 'noise-a-1']]],
      [history.undo[3].after, [['s1', 'noise-a-2']]],
    ]);
    let text = all(log.write(history, (each) => drawn.get(each))).value;
    drawn.set(history.undo[3].after, [['s1', 'noise-a-3']]);
    text += all(log.write(history, (each) => drawn.get(each))).value;
    expect(all(log.write(history, (each) => drawn.get(each))).value).toBe('');
    const kept = read(text);
    const { undo } = kept.history;
    expect([...kept.drawn]).toEqual([
      [undo[1].after, [['s1', 'noise-a-1']]],
      [undo[3].after, [['s1', 'noise-a-3']]],
    ]);
  });

  it('tells values that look like its own marks from them', () => {
    const log = new HistoryLog<Entry>();
    const before = { ...start, groups: { $: 3, deep: { $: { $: 1 } } } };
    const history = withEdit<Entry>(NO_HISTORY, {
      id: 'odd',
      label: LONG,
      at: 1,
      before,
      after: { ...before, selection: { $: 'text' } },
      note: { by: 'Claude', say: `${LONG}\n${LONG}` },
    });
    const text = all(log.write(history)).value;
    expect(read(text).history).toEqual(history);
  });

  it('cut short reads as far as it goes, and another version’s doesn’t', () => {
    const log = new HistoryLog<Entry>();
    const history = edits(NO_HISTORY, 5);
    const text = all(log.write(history)).value;
    const more = all(log.write(edits(history, 5))).value;
    const kept = read(text + more.slice(0, more.length / 2));
    expect(kept.history).toEqual(history);
    expect(kept.log).toBeNull();
    expect(() => read(text.replace('"history":1', '"history":2'))).toThrow();
    expect(() => read('')).toThrow();
  });
});
