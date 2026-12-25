/*
 * A photo's history (its edits, each with an id) as a list that is walked: what was done, what was
 * undone and can be done again, and what was left behind. Going back and
 * then doing something else leaves what came after there: nothing is lost,
 * it hangs on the entry it came after and can be brought back, what is there
 * then left in its turn. Pure: the store keeps what these give.
 */

/** An edit in it. */
type Entry = { id: string };

/** As many edits as Photoshop's History keeps at most, on the way walked, and as many again left beside it. */
export const HISTORY_LIMIT = 1000;

/** Edits undone and then left, as something else was done there. */
export type LeftEdits<E extends Entry = Entry> = {
  id: string;
  /** The entry they come after; null: the photo as the history begins. */
  after: string | null;
  /** First to last. */
  entries: readonly E[];
  /** The entry that took their place; null when others were brought back. */
  by: string | null;
};

export type History<E extends Entry = Entry> = {
  /** Done, the last at the end. */
  undo: readonly E[];
  /** Undone, the next to do again at the end. */
  redo: readonly E[];
  /** Left, the last left at the end. */
  left: readonly LeftEdits<E>[];
  /** Its first edits went, as there were too many: it no longer begins with the photo as it opened. */
  cut: boolean;
};

export const NO_HISTORY: History<never> = {
  undo: [],
  redo: [],
  left: [],
  cut: false,
};

/** Every edit on the way walked, the first first. */
export const wayOf = <E extends Entry>({ undo, redo }: History<E>): E[] => [
  ...undo,
  ...[...redo].reverse(),
];

/** The history within its limits, and without what is left on an entry that is gone. */
function kept<E extends Entry>(history: History<E>): History<E> {
  const over = history.undo.length - HISTORY_LIMIT;
  const undo = over > 0 ? history.undo.slice(over) : history.undo;
  const cut = history.cut || over > 0;
  let left = history.left;
  for (;;) {
    const held = heldBy({ ...history, undo, cut, left });
    const count = held.reduce((sum, { entries }) => sum + entries.length, 0);
    // The first left goes whole, with what was left on it.
    left = count > HISTORY_LIMIT ? held.slice(1) : held;
    if (count <= HISTORY_LIMIT) break;
  }
  return { ...history, undo, cut, left };
}

/** What is left on an entry that is there: on the way, or among what is left itself. */
function heldBy<E extends Entry>(history: History<E>): readonly LeftEdits<E>[] {
  const { left, cut } = history;
  if (!left.length) return left;
  const there = new Set<string | null>(wayOf(history).map(({ id }) => id));
  if (!cut) there.add(null);
  let waiting = left;
  for (let found = true; found; ) {
    found = false;
    const still: LeftEdits<E>[] = [];
    for (const each of waiting) {
      if (!there.has(each.after)) {
        still.push(each);
        continue;
      }
      for (const { id } of each.entries) there.add(id);
      found = true;
    }
    waiting = still;
  }
  if (!waiting.length) return left;
  const gone = new Set(waiting);
  return left.filter((each) => !gone.has(each));
}

/** Edits left in place of which `by` came; the history as it is when there are none. */
const leaving = <E extends Entry>(
  history: History<E>,
  entries: readonly E[],
  after: string | null,
  by: string | null,
): readonly LeftEdits<E>[] =>
  entries.length
    ? [...history.left, { id: crypto.randomUUID(), after, entries, by }]
    : history.left;

/** One more edit: what was undone is left where it was. */
export function withEdit<E extends Entry>(
  history: History<E>,
  entry: E,
): History<E> {
  const { undo, redo, cut } = history;
  const left = leaving(
    history,
    [...redo].reverse(),
    undo.at(-1)?.id ?? null,
    entry.id,
  );
  return kept({ undo: [...undo, entry], redo: [], left, cut });
}

/** The history gone to where `to` is the last edit done (null: none); null when there is no such one, or it is there. */
export function goneTo<E extends Entry>(
  history: History<E>,
  to: string | null,
): History<E> | null {
  const way = wayOf(history);
  const done = to === null ? 0 : way.findIndex(({ id }) => id === to) + 1;
  if (to !== null && !done) return null;
  if (done === history.undo.length) return null;
  return {
    ...history,
    undo: way.slice(0, done),
    redo: way.slice(done).reverse(),
  };
}

/** What was left brought back, at its end: what came after there is left in its place. Null when nothing on the way holds it. */
export function broughtBack<E extends Entry>(
  history: History<E>,
  leftId: string,
): History<E> | null {
  const back = history.left.find(({ id }) => id === leftId);
  if (!back) return null;
  const way = wayOf(history);
  const at =
    back.after === null ? 0 : way.findIndex(({ id }) => id === back.after) + 1;
  if (back.after !== null && !at) return null;
  const left = leaving(history, way.slice(at), back.after, null);
  return kept({
    undo: [...way.slice(0, at), ...back.entries],
    redo: [],
    left: left.filter((each) => each !== back),
    cut: history.cut,
  });
}

/** The history with the edit `by` as if it was never made: what it had left can be done again. */
export function asBefore<E extends Entry>(
  history: History<E>,
  by: string,
): History<E> {
  const back = history.left.find((each) => each.by === by);
  if (!back || history.redo.length) return history;
  if ((history.undo.at(-1)?.id ?? null) !== back.after) return history;
  return {
    ...history,
    redo: [...back.entries].reverse(),
    left: history.left.filter((each) => each !== back),
  };
}

/** What is left on an entry of the way (null: on the photo as it opened), the last left first. */
export const leftOn = <E extends Entry>(
  { left }: Pick<History<E>, 'left'>,
  entryId: string | null,
): LeftEdits<E>[] => left.filter(({ after }) => after === entryId).reverse();

const has = <E extends Entry>({ undo, redo, left }: History<E>, entry: E) =>
  undo.includes(entry) ||
  redo.includes(entry) ||
  left.some(({ entries }) => entries.includes(entry));

/** Whether an edit there before is the last one done now, or none is: Undo, Redo, or a step of the list came between, however far. */
export function wentTo<E extends Entry>(
  before: History<E>,
  now: History<E>,
): boolean {
  const [was, is] = [before.undo.at(-1), now.undo.at(-1)];
  if (was === is) return false;
  return (!was || has(now, was)) && (!is || has(before, is));
}

/** Whether an entry is one the history had before, not an edit made since. */
export const wasThere = has;
