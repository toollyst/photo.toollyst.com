import {
  type Collection,
  type KeywordEntry,
  type PeopleIndex,
  type PhotoStack,
  readCollections,
  readKeywordList,
  readPeople,
  readSnapshots,
  readStacks,
  type SavedDocument,
  type SavedSnapshot,
  type Snapshot,
} from '@photo/doc';

import { files } from '../../../shared/platform';
import type { WorkRecord } from '../model/types';
import { workRefs } from './assets';
import { byEdited, readWorkRecord } from './record';

/*
 * Works in the device's file store (the platform's FileStore):
 *   works/<id>/work.json          the record: name, times, source, thumbnail
 *   works/<id>/document.json      the document (savedDocument)
 *   works/<id>/snapshots.json     its snapshots (savedSnapshots), if any
 *   works/<id>/thumb              a small picture of the result
 *   works/<id>/assets/<asset id>  pixels its layers draw (pasted, baked)
 * Never the photo: the record refers to it. The record is written last, so
 * a work only counts once everything it names is in place.
 */

const ROOT = 'works';
const dirOf = (id: string) => `${ROOT}/${id}`;

const readJson = async (path: string): Promise<unknown> => {
  const file = await files().read(path);
  if (!file) return null;
  try {
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
};

/** Every kept work's record, newest first. Damaged ones are skipped. */
export async function listWorkRecords(): Promise<WorkRecord[]> {
  const records: WorkRecord[] = [];
  for (const id of await files().folders(ROOT)) {
    const record = readWorkRecord(await readJson(`${dirOf(id)}/work.json`));
    if (record?.id === id) records.push(record);
  }
  return records.sort(byEdited);
}

/**
 * Every reference the kept works hold to the person's files, or null when
 * a work can't be read (damaged, written by a newer app, the store
 * failing): then no one can tell which references are still in use.
 */
export async function keptWorkRefs(): Promise<Set<string> | null> {
  try {
    const refs = new Set<string>();
    for (const id of await files().folders(ROOT)) {
      const record = readWorkRecord(await readJson(`${dirOf(id)}/work.json`));
      if (record?.id !== id) return null;
      for (const ref of workRefs(record)) refs.add(ref);
    }
    return refs;
  } catch {
    return null;
  }
}

export async function readWorkRecordOf(id: string): Promise<WorkRecord | null> {
  const record = readWorkRecord(await readJson(`${dirOf(id)}/work.json`));
  return record?.id === id ? record : null;
}

/** The kept document, as written: read it with doc's readDocument. */
export const readWorkDocument = (id: string): Promise<unknown> =>
  readJson(`${dirOf(id)}/document.json`);

/**
 * The kept snapshots, migrated as documents are; none when there are none.
 * Throws when a newer version of the app wrote them.
 */
export const readWorkSnapshots = async (id: string): Promise<Snapshot[]> =>
  readSnapshots(await readJson(`${dirOf(id)}/snapshots.json`));

export const readWorkThumb = (id: string): Promise<File | null> =>
  files().read(`${dirOf(id)}/thumb`);

export async function readWorkAsset(
  id: string,
  assetId: string,
): Promise<Blob | null> {
  const file = await files().read(`${dirOf(id)}/assets/${assetId}`);
  return file ? new Blob([file], { type: 'image/png' }) : null;
}

/**
 * Writes a work: the assets it names that aren't kept yet (`assets`, by
 * id), its document and thumbnail when given, then its record; assets the
 * record no longer names go. `kept` is what was kept before (the last
 * record's assets).
 */
export async function writeWork({
  record,
  document,
  snapshots,
  thumb,
  assets,
  kept,
}: {
  record: WorkRecord;
  document?: SavedDocument;
  snapshots?: SavedSnapshot[];
  thumb?: Blob;
  assets: Map<string, Blob>;
  kept: readonly string[];
}): Promise<void> {
  const dir = dirOf(record.id);
  for (const id of record.assets) {
    const blob = assets.get(id);
    if (blob && !kept.includes(id)) {
      await files().write(`${dir}/assets/${id}`, blob);
    }
  }
  if (document) {
    await files().write(`${dir}/document.json`, JSON.stringify(document));
  }
  if (snapshots) {
    if (snapshots.length) {
      await files().write(`${dir}/snapshots.json`, JSON.stringify(snapshots));
    } else await files().remove(`${dir}/snapshots.json`);
  }
  if (thumb) await files().write(`${dir}/thumb`, thumb);
  await files().write(`${dir}/work.json`, JSON.stringify(record));
  for (const id of kept) {
    if (!record.assets.includes(id)) {
      await files().remove(`${dir}/assets/${id}`);
    }
  }
}

export const removeWorkFiles = (id: string) => files().remove(dirOf(id));

/**
 * Every kept work and the library about them (collections, stacks,
 * keywords, people's faces), whole: what a work that can't be read left
 * goes too. Throws when the device can't remove them.
 */
export async function removeAllWorkFiles() {
  await files().remove(ROOT);
  await files().remove(LIBRARY);
}

/*
 * Collections (Lightroom's): which works go together, by id, kept apart
 * from the works (a work is in any number of them):
 *   library/collections.json
 */

const LIBRARY = 'library';
const COLLECTIONS = `${LIBRARY}/collections.json`;

export const readWorkCollections = async (): Promise<Collection[]> =>
  readCollections(await readJson(COLLECTIONS));

export const writeWorkCollections = (collections: readonly Collection[]) =>
  files().write(COLLECTIONS, JSON.stringify(collections));

/*
 * Stacks (Lightroom's): works of one moment under the one on top, by id
 * (a work is in one at most):
 *   library/stacks.json
 */

const STACKS = `${LIBRARY}/stacks.json`;

export const readWorkStacks = async (): Promise<PhotoStack[]> =>
  readStacks(await readJson(STACKS));

export const writeWorkStacks = (stacks: readonly PhotoStack[]) =>
  files().write(STACKS, JSON.stringify(stacks));

/*
 * The Keyword List (Lightroom's): keywords under others, their synonyms,
 * and which stay out of exports; the photos keep their own words:
 *   library/keywords.json
 */

const KEYWORDS = `${LIBRARY}/keywords.json`;

export const readWorkKeywords = async (): Promise<KeywordEntry[]> =>
  readKeywordList(await readJson(KEYWORDS));

export const writeWorkKeywords = (list: readonly KeywordEntry[]) =>
  files().write(KEYWORDS, JSON.stringify(list));

/*
 * People (Lightroom's People view): the faces found in the photos, by work
 * id, and who each is once named; kept on this device only:
 *   library/people.json
 */

const PEOPLE = `${LIBRARY}/people.json`;

export const readWorkPeople = async (): Promise<PeopleIndex> =>
  readPeople(await readJson(PEOPLE));

export const writeWorkPeople = (people: PeopleIndex) =>
  files().write(PEOPLE, JSON.stringify(people));
