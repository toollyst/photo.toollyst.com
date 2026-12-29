import { files } from '../../../shared/platform';
import type { WorkRecord } from '../model/types';
import { workRefs } from './assets';
import { readWorkRecord } from './record';

/*
 * Every work's record in one file, so Home shows thousands at once rather
 * than after reading each work's own:
 *   library/works.json          what the list shows of each work
 *   library/changed/<id>~<n>/work  written before a work the file lists changes
 * The records stay the truth (`works/<id>/work.json`): a work changed since
 * the file was written says so, one the file doesn't have is found by its
 * folder, one whose folder is gone is left out, and a damaged or missing
 * file only means every record is read again. So the app may stop anywhere.
 */

const LIST = 'library/works.json';
const CHANGED = 'library/changed';
const VERSION = 2;

/** The work a mark is of: each mark is one of its own, so letting an old one go never takes a new one. */
const markedId = (mark: string) => mark.slice(0, mark.lastIndexOf('~'));

/** A work's record as the list keeps it: without what only opening it needs. */
export type ListedWork = {
  record: WorkRecord;
  /** Every reference it holds to the person's files (`workRefs`). */
  refs: string[];
  /** The files of its own it keeps, under its folder: pixels, answers. */
  keeps: string[];
  /** Those of them its history alone uses, its own files too. */
  past: string[];
};

/** What the list keeps of a record. */
export const listed = (record: WorkRecord): ListedWork => {
  const { answers, history, ...rest } = record;
  const log = (history?.files ?? []).map((name) => `history/${name}`);
  return {
    record: { ...rest, assets: [], linked: {} },
    refs: [...new Set(workRefs(record))],
    keeps: [
      ...record.assets.map((id) => `assets/${id}`),
      ...(answers?.files ?? []).map((key) => `answers/${key}`),
      ...log,
    ],
    past: [
      ...(history?.past.assets ?? []).map((id) => `assets/${id}`),
      ...(history?.past.answers ?? []).map((key) => `answers/${key}`),
      ...log,
    ],
  };
};

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((each): each is string => typeof each === 'string')
    : [];

/** The works the file lists, by id, but for those changed since; none when it doesn't read. */
export async function readListFile(): Promise<Map<string, ListedWork>> {
  const works = new Map<string, ListedWork>();
  // Those changed first: one that changes while the file is read is
  // written and told of by this window itself.
  const changed = new Set((await files().folders(CHANGED)).map(markedId));
  const file = await files().read(LIST);
  if (!file) return works;
  const raw: unknown = await file
    .text()
    .then(JSON.parse)
    .catch(() => null);
  const { version, works: list } = (raw ?? {}) as Record<string, unknown>;
  if (version !== VERSION || !Array.isArray(list)) return works;
  for (const each of list) {
    const record = readWorkRecord(each?.record);
    if (!record || changed.has(record.id)) continue;
    works.set(record.id, {
      record,
      refs: strings(each.refs),
      keeps: strings(each.keeps),
      past: strings(each.past),
    });
  }
  return works;
}

/** The works the file lists as they are on the device; null until this window read or wrote it. */
let asListed: Set<string> | null = null;
/** Works being written: the list in memory doesn't have them as they are yet. */
const changing = new Set<string>();

/** What a read of the file found is as it is there. */
export function noteListed(ids: Iterable<string>) {
  asListed = new Set(ids);
}

/**
 * Says that a work is about to change, before its record is written: until
 * the file is written with it, its own record is read instead.
 */
export async function markChanged(id: string) {
  changing.add(id);
  // One the file doesn't have is found by its folder.
  if (asListed && !asListed.delete(id)) return;
  const mark = `${id}~${crypto.randomUUID().slice(0, 8)}`;
  await files().write(`${CHANGED}/${mark}/work`, '');
}

/** The list in memory has the work as it is now: the file will too. */
export const noteChanged = (id: string) => changing.delete(id);

/** Writes the list as it is now, and lets the marks of what it has go. */
export async function writeListFile(list: readonly ListedWork[]) {
  // One being written is left out: nothing may say on the device that it changed.
  const works = list.filter(({ record }) => !changing.has(record.id));
  // One marked from here on changed after `list` was read.
  noteListed(works.map(({ record }) => record.id));
  try {
    const marked = await files().folders(CHANGED);
    await files().write(LIST, JSON.stringify({ version: VERSION, works }));
    const listedNow = new Set(list.map(({ record }) => record.id));
    for (const mark of marked) {
      const id = markedId(mark);
      // Those of works that went are no use either.
      if (asListed?.has(id) || !(listedNow.has(id) || changing.has(id))) {
        await files().remove(`${CHANGED}/${mark}`);
      }
    }
  } catch (error) {
    // The file may be the one before: what changes next is marked.
    asListed = null;
    throw error;
  }
}
