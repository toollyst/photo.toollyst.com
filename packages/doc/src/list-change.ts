/*
 * A list of entries on a layer changed as Illustrator's panels change
 * theirs (the Appearance panel's fills and strokes, an outline's live
 * effects): one added, some of one's values changed, one duplicated,
 * moved, removed, or all cleared. Places are from 0, the top.
 */

/** What changes in a list; `Add` is a new entry, `Change` some of one's values. */
export type ListChange<Add, Change> =
  /** A new entry, at `at` (the top when left out). */
  | { action: 'add'; entry: Add; at?: number }
  /** Some of an entry's values. */
  | { action: 'change'; index: number; entry: Change }
  /** A copy right above it. */
  | { action: 'duplicate'; index: number }
  | { action: 'move'; from: number; to: number }
  | { action: 'remove'; index: number }
  /** None left. */
  | { action: 'clear' };

const within = (index: number, length: number) =>
  Number.isInteger(index) && index >= 0 && index < length;

/**
 * The list after `change`, and the place of the entry it touched (−1 when
 * cleared); null when the place is not there, the list is full (`max`), or
 * the entry is not one. `make` makes a valid entry from some values over
 * another's (or the defaults); `full` says every value of a kept one. An
 * entry changed keeps its type: another type would mean other values.
 */
export function changeList<T, F extends { type: string }>(
  list: readonly T[],
  change: ListChange<Partial<F> & { type: F['type'] }, Partial<F>>,
  {
    max,
    make,
    full,
  }: {
    max: number;
    make: (values: Partial<F>, over?: F) => T | null;
    full: (entry: T) => F;
  },
): { list: T[]; index: number } | null {
  const next = [...list];
  switch (change.action) {
    case 'add': {
      if (list.length >= max) return null;
      const entry = make(change.entry);
      if (!entry) return null;
      const at = Math.max(0, Math.min(list.length, Math.round(change.at ?? 0)));
      next.splice(at, 0, entry);
      return { list: next, index: at };
    }
    case 'change': {
      if (!within(change.index, list.length)) return null;
      const was = full(list[change.index]);
      const entry = make({ ...change.entry, type: was.type }, was);
      if (!entry) return null;
      next[change.index] = entry;
      return { list: next, index: change.index };
    }
    case 'duplicate': {
      if (!within(change.index, list.length)) return null;
      if (list.length >= max) return null;
      next.splice(change.index, 0, structuredClone(list[change.index]));
      return { list: next, index: change.index };
    }
    case 'move': {
      const { from, to } = change;
      if (!within(from, list.length) || !within(to, list.length)) return null;
      if (from === to) return null;
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return { list: next, index: to };
    }
    case 'remove': {
      if (!within(change.index, list.length)) return null;
      next.splice(change.index, 1);
      return { list: next, index: change.index };
    }
    case 'clear':
      return list.length ? { list: [], index: -1 } : null;
  }
}
