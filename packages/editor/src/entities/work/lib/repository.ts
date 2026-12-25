import {
  type Collection,
  type KeywordEntry,
  NO_PEOPLE,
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
import { FLOAT_TIFF_TYPE, isFloatTiff } from '@photo/engine';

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
 *   works/<id>/answers/<key>      what models drew for its layers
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
 * The kept snapshots; none when there are none.
 * Throws when another version of the app wrote them.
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
  if (!file) return null;
  // The files keep no type: the pixels the app made are float TIFFs.
  const type = (await isFloatTiff(file)) ? FLOAT_TIFF_TYPE : 'image/png';
  return new Blob([file], { type });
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

const answerPath = (id: string, key: string) => `${dirOf(id)}/answers/${key}`;

/**
 * What a model drew for a work's layers, by its key; null when it isn't
 * there: a write the disk had no room for leaves an empty file on the web.
 */
export async function readWorkAnswer(
  id: string,
  key: string,
): Promise<File | null> {
  const file = await files().read(answerPath(id, key));
  return file?.size ? file : null;
}

/** Its bytes there; 0 when it isn't. */
export const workAnswerSize = async (id: string, key: string) =>
  (await files().size(answerPath(id, key))) ?? 0;

export const hasWorkAnswer = async (id: string, key: string) =>
  (await workAnswerSize(id, key)) > 0;

export const writeWorkAnswer = (id: string, key: string, file: Blob) =>
  files().write(answerPath(id, key), file);

export const removeWorkAnswer = (id: string, key: string) =>
  files().remove(answerPath(id, key));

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

/** A library file as read, and where one that didn't read was set aside. */
export type LibraryRead<T> = { value: T; setAside: string | null };

/**
 * Reads a library file: `empty` when there is none. One that doesn't read
 * (not JSON, or not the shape `is` expects) is never written over: it is
 * kept beside it under another name, and the list starts again. Throws
 * when the device can't read or set it aside, so nothing saves over it.
 */
async function readLibraryFile<T>(
  path: string,
  is: (raw: unknown) => boolean,
  read: (raw: unknown) => T,
  empty: T,
): Promise<LibraryRead<T>> {
  const file = await files().read(path);
  if (!file) return { value: empty, setAside: null };
  const text = await file.text();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = undefined;
  }
  if (raw !== undefined && is(raw)) return { value: read(raw), setAside: null };
  const aside = path.replace(/\.json$/, `.unreadable-${Date.now()}.json`);
  await files().write(aside, text);
  await files().remove(path);
  return { value: empty, setAside: aside };
}

const isList = (raw: unknown) => Array.isArray(raw);
const isRecord = (raw: unknown) =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw);

const COLLECTIONS = `${LIBRARY}/collections.json`;

export const readWorkCollections = (): Promise<LibraryRead<Collection[]>> =>
  readLibraryFile(COLLECTIONS, isList, readCollections, []);

export const writeWorkCollections = (collections: readonly Collection[]) =>
  files().write(COLLECTIONS, JSON.stringify(collections));

/*
 * Stacks (Lightroom's): works of one moment under the one on top, by id
 * (a work is in one at most):
 *   library/stacks.json
 */

const STACKS = `${LIBRARY}/stacks.json`;

export const readWorkStacks = (): Promise<LibraryRead<PhotoStack[]>> =>
  readLibraryFile(STACKS, isList, readStacks, []);

export const writeWorkStacks = (stacks: readonly PhotoStack[]) =>
  files().write(STACKS, JSON.stringify(stacks));

/*
 * The Keyword List (Lightroom's): keywords under others, their synonyms,
 * and which stay out of exports; the photos keep their own words:
 *   library/keywords.json
 */

const KEYWORDS = `${LIBRARY}/keywords.json`;

export const readWorkKeywords = (): Promise<LibraryRead<KeywordEntry[]>> =>
  readLibraryFile(KEYWORDS, isList, readKeywordList, []);

export const writeWorkKeywords = (list: readonly KeywordEntry[]) =>
  files().write(KEYWORDS, JSON.stringify(list));

/*
 * People (Lightroom's People view): the faces found in the photos, by work
 * id, and who each is once named; kept on this device only:
 *   library/people.json
 */

const PEOPLE = `${LIBRARY}/people.json`;

export const readWorkPeople = (): Promise<LibraryRead<PeopleIndex>> =>
  readLibraryFile(PEOPLE, isRecord, readPeople, NO_PEOPLE);

export const writeWorkPeople = (people: PeopleIndex) =>
  files().write(PEOPLE, JSON.stringify(people));
