import {
  type DrawnWith,
  type History,
  type HistoryEntry,
  HistoryLog,
  type KeptHistory,
  NO_HISTORY,
  type PhotoDocument,
} from '@photo/doc';

import { inSlices } from '../../../shared/lib/in-slices';
import { readWorkLog } from '../lib/repository';
import type { WorkRecord } from './types';

/*
 * What was done to each open photo, kept with its work: a log
 * (`doc`'s `history-log.ts`) in a few files, of which a save writes only
 * the last again, with what is new at its end.
 */

/** A file of the log is added to until it is this long. */
const LONGEST = 1 << 18;

type Open = {
  log: HistoryLog<HistoryEntry>;
  files: readonly string[];
  /** What the last of them holds. */
  tail: string;
};

const open = new Map<string, Open>();

/** A work's history as it was kept, its log open to go on with; null when there is none, or none this version reads. */
export async function readWorkHistory({
  id,
  history,
}: WorkRecord): Promise<KeptHistory<HistoryEntry> | null> {
  open.delete(id);
  if (!history) return null;
  const { files, cut = false } = history;
  if (!files.length) {
    return { history: { ...NO_HISTORY, cut }, drawn: new Map(), log: null };
  }
  const all = await Promise.all(files.map((name) => readWorkLog(id, name)));
  // As far as the first that isn't there.
  const lost = all.indexOf(null);
  const texts = (lost < 0 ? all : all.slice(0, lost)) as string[];
  const kept = await inSlices(
    HistoryLog.read<HistoryEntry>(texts.join('')),
  ).catch(() => null);
  if (kept?.log && lost < 0) {
    open.set(id, { log: kept.log, files, tail: texts.at(-1) ?? '' });
  }
  return kept;
}

/** What is to be written for a work to have `history`: the names of all its files, and the text of those that change. */
export type LoggedHistory = {
  files: readonly string[];
  log: ReadonlyMap<string, string>;
  /** Once they are written: the next save goes on from there. */
  done: () => void;
};

/** The history as a work keeps it; null when there is nothing to. One that isn't `done` is written whole the next time. */
export async function logHistory(
  id: string,
  history: History<HistoryEntry>,
  drawnWith: (document: PhotoDocument) => DrawnWith | undefined,
): Promise<LoggedHistory | null> {
  const { undo, redo, left, cut } = history;
  const isEmpty = !undo.length && !redo.length && !left.length;
  if (isEmpty && !cut) return null;
  let on = open.get(id);
  open.delete(id);
  if (isEmpty) return { files: [], log: new Map(), done: () => {} };
  if (!on || on.log.isStale(history)) {
    on = { log: new HistoryLog(), files: [], tail: '' };
  }
  const { log } = on;
  let { files, tail } = on;
  const text = await inSlices(log.write(history, drawnWith));
  const written = new Map<string, string>();
  if (text) {
    if (!files.length || tail.length + text.length > LONGEST) {
      files = [...files, crypto.randomUUID()];
      tail = '';
    }
    tail += text;
    written.set(files[files.length - 1], tail);
  }
  const done = () => open.set(id, { log, files, tail });
  return { files, log: written, done };
}

/** The photo closed, and its work is written. */
export const forgetHistoryLog = (id: string) => open.delete(id);

/** No work is kept any more: what was written is gone. */
export const forgetHistoryLogs = () => open.clear();
