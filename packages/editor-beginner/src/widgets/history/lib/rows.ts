import { type History, type LeftEdits, wayOf } from '@photo/doc';
import type { HistoryEntry } from '@photo/editor';

/** A line of the history: an edit, or what the photo was before any. */
export type HistoryRow = {
  /** The entry's; null where the history begins. */
  id: string | null;
  entry: HistoryEntry | null;
  /** Gone back from: it can be done again. */
  undone: boolean;
  /** The last one done: the photo is as it left it. */
  now: boolean;
  /** Edits left here as something else was done, the last left first. */
  left: readonly LeftEdits<HistoryEntry>[];
};

/** A photo's history as its list shows it: the newest on top, what it begins with at the bottom. */
export function historyRows(history: History<HistoryEntry>): HistoryRow[] {
  const left = new Map<string | null, LeftEdits<HistoryEntry>[]>();
  for (const each of history.left) {
    left.set(each.after, [each, ...(left.get(each.after) ?? [])]);
  }
  const done = history.undo.length;
  const row = (entry: HistoryEntry | null, count: number): HistoryRow => ({
    id: entry?.id ?? null,
    entry,
    undone: count > done,
    now: count === done,
    left: left.get(entry?.id ?? null) ?? [],
  });
  return [
    row(null, 0),
    ...wayOf(history).map((entry, i) => row(entry, i + 1)),
  ].reverse();
}

/** How many edits were left in one place. */
export const editsLeft = (left: HistoryRow['left']): number =>
  left.reduce((count, { entries }) => count + entries.length, 0);
