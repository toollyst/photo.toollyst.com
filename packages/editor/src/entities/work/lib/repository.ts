import {
  type Collection,
  documentText,
  type KeywordEntry,
  NO_PEOPLE,
  type PeopleIndex,
  type PhotoStack,
  type PublishedFolder,
  readCollections,
  readKeywordList,
  readPeople,
  readPublished,
  readSnapshots,
  readStacks,
  readWatched,
  type SavedDocument,
  type SavedSnapshot,
  type Snapshot,
  type WatchedFolder,
} from '@photo/doc';
import { FLOAT_TIFF_TYPE, isFloatTiff } from '@photo/engine';

import { eachOf } from '../../../shared/lib/each-of';
import { files } from '../../../shared/platform';
import type { SmallCopies } from '../model/small';
import type { WorkRecord } from '../model/types';
import { workRefs } from './assets';
import {
  type ListedWork,
  listed,
  markChanged,
  noteListed,
  readListFile,
} from './list-file';
import { byEdited, readWorkRecord } from './record';
import {
  isTable,
  keepTable,
  letTableGo,
  readTable,
  tableShare,
} from './tables';

/*
 * Works in the device's file store (the platform's FileStore):
 *   works/<id>/work.json          the record: name, times, source, thumbnail
 *   works/<id>/document.json      the document (savedDocument)
 *   works/<id>/snapshots.json     its snapshots (savedSnapshots), if any
 *   works/<id>/thumb              a small picture of the result
 *   works/<id>/assets/<asset id>  pixels its layers draw (pasted, baked)
 *                                 (a LUT's table is kept once for all: `tables.ts`)
 *   works/<id>/answers/<key>      what models drew for its layers
 *   works/<id>/history/<name>     what was done to it (`model/history.ts`)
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

/** How many records are read at once: a device answers many sooner than one after another. */
const AT_ONCE = 64;

/**
 * Every kept work as the list shows it, newest first: from the one file
 * that lists them (`list-file.ts`), and the records of those it doesn't
 * have as they are. Damaged ones are skipped. `read`: how many records were
 * read, for whoever writes the file again.
 */
export async function listWorks(): Promise<{
  works: ListedWork[];
  read: number;
}> {
  // Neither waits for the other.
  const [known, folders] = await Promise.all([
    readListFile().catch(() => new Map<string, ListedWork>()),
    files().folders(ROOT),
  ]);
  const works: ListedWork[] = [];
  const rest: string[] = [];
  for (const id of folders) {
    const work = known.get(id);
    if (work) works.push(work);
    else rest.push(id);
  }
  noteListed(works.map(({ record }) => record.id));
  await eachOf(rest, AT_ONCE, async (id) => {
    const record = await readWorkRecordOf(id).catch(() => null);
    if (record) works.push(listed(record));
  });
  return {
    works: works.sort((a, b) => byEdited(a.record, b.record)),
    read: rest.length,
  };
}

/**
 * Every reference the kept works hold to the person's files, or null when
 * a work can't be read (damaged, written by a newer app, the store
 * failing): then no one can tell which references are still in use.
 * `known`: what the list in memory says the works it has refer to.
 */
export async function keptWorkRefs(
  known: ReadonlyMap<string, readonly string[]> = new Map(),
): Promise<Set<string> | null> {
  try {
    const refs = new Set<string>();
    const rest: string[] = [];
    for (const id of await files().folders(ROOT)) {
      const held = known.get(id);
      if (!held) rest.push(id);
      for (const ref of held ?? []) refs.add(ref);
    }
    let whole = true;
    await eachOf(rest, AT_ONCE, async (id) => {
      const record = await readWorkRecordOf(id);
      if (!record) whole = false;
      for (const ref of record ? workRefs(record) : []) refs.add(ref);
    });
    return whole ? refs : null;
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
  if (!file) return isTable(assetId) ? readTable(assetId) : null;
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
  log = new Map(),
  keptLog = record.history?.files ?? [],
}: {
  record: WorkRecord;
  document?: SavedDocument;
  snapshots?: SavedSnapshot[];
  thumb?: Blob;
  assets: Map<string, Blob>;
  kept: readonly string[];
  /** What of its history's files is written, by name. */
  log?: ReadonlyMap<string, string>;
  /** Those that were there before: what the record no longer names goes. */
  keptLog?: readonly string[];
}): Promise<void> {
  const dir = dirOf(record.id);
  for (const id of record.assets) {
    const blob = assets.get(id);
    if (blob && !kept.includes(id)) {
      if (isTable(id)) await keepTable(id, blob, record.id);
      else await files().write(`${dir}/assets/${id}`, blob);
    }
  }
  // Ahead of the document: one more edit there than here is nothing lost.
  for (const [name, text] of log) {
    await files().write(`${dir}/history/${name}`, text);
  }
  if (document) {
    await files().write(`${dir}/document.json`, documentText(document));
  }
  if (snapshots) {
    if (snapshots.length) {
      await files().write(`${dir}/snapshots.json`, JSON.stringify(snapshots));
    } else await files().remove(`${dir}/snapshots.json`);
  }
  if (thumb) await files().write(`${dir}/thumb`, thumb);
  await markChanged(record.id);
  await files().write(`${dir}/work.json`, JSON.stringify(record));
  for (const id of kept) {
    if (!record.assets.includes(id)) {
      await files().remove(`${dir}/assets/${id}`);
      if (isTable(id)) await letTableGo(id, record.id);
    }
  }
  for (const name of keptLog) {
    if (!record.history?.files.includes(name)) {
      await files().remove(`${dir}/history/${name}`);
    }
  }
}

/** One of the files a work's history is in; null when it isn't there. */
export const readWorkLog = async (id: string, name: string) =>
  (await (await files().read(`${dirOf(id)}/history/${name}`))?.text()) ?? null;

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

/** Bytes one of the files a work keeps takes (`Work.keeps`); 0 when it isn't there. */
export const workFileSize = async (id: string, path: string) =>
  (await files().size(`${dirOf(id)}/${path}`)) ??
  (await tableShare(path.slice(path.lastIndexOf('/') + 1)));

/** Its bytes there; 0 when it isn't. */
export const workAnswerSize = async (id: string, key: string) =>
  (await files().size(answerPath(id, key))) ?? 0;

export const hasWorkAnswer = async (id: string, key: string) =>
  (await workAnswerSize(id, key)) > 0;

export const writeWorkAnswer = (id: string, key: string, file: Blob) =>
  files().write(answerPath(id, key), file);

export const removeWorkAnswer = (id: string, key: string) =>
  files().remove(answerPath(id, key));

/** Pixels of a work's go from the device; a LUT's table, that others may have too, stays. */
export const removeWorkAsset = async (id: string, assetId: string) => {
  if (!isTable(assetId)) {
    await files().remove(`${dirOf(id)}/assets/${assetId}`);
  }
};

export async function removeWorkFiles(id: string) {
  const tables = (await readWorkRecordOf(id))?.assets.filter(isTable) ?? [];
  await files().remove(dirOf(id));
  for (const table of tables) await letTableGo(table, id);
}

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
 * Folders photos were exported to and are kept up with (Lightroom's
 * Publish to a Hard Drive):
 *   library/published.json
 */

const PUBLISHED = `${LIBRARY}/published.json`;

export const readWorkPublished = (): Promise<LibraryRead<PublishedFolder[]>> =>
  readLibraryFile(PUBLISHED, isList, readPublished, []);

export const writeWorkPublished = (published: readonly PublishedFolder[]) =>
  files().write(PUBLISHED, JSON.stringify(published));

/*
 * Folders looked in for photos that come there (Lightroom's Auto Import),
 * with what was seen in each:
 *   library/watched.json
 */

const WATCHED = `${LIBRARY}/watched.json`;

export const readWorkWatched = (): Promise<LibraryRead<WatchedFolder[]>> =>
  readLibraryFile(WATCHED, isList, readWatched, []);

export const writeWorkWatched = (watched: readonly WatchedFolder[]) =>
  files().write(WATCHED, JSON.stringify(watched));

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

/*
 * What was last written in the `.xmp` beside each photo, by its work:
 *   library/beside.json
 */

const BESIDE = `${LIBRARY}/beside.json`;

export const readWorkBeside = (): Promise<
  LibraryRead<Record<string, unknown>>
> =>
  readLibraryFile(
    BESIDE,
    isRecord,
    (raw) => raw as Record<string, unknown>,
    {},
  );

export const writeWorkBeside = (beside: Readonly<Record<string, unknown>>) =>
  files().write(BESIDE, JSON.stringify(beside));

/*
 * A photo made small, kept with its work for when its file is away
 * (Lightroom's Smart Previews), and what is known of each:
 *   works/<id>/small
 *   library/small.json
 */

const smallPath = (id: string) => `${dirOf(id)}/small`;

export const readWorkSmall = async (id: string): Promise<File | null> => {
  const file = await files().read(smallPath(id));
  return file?.size ? file : null;
};

export const writeWorkSmall = (id: string, file: Blob) =>
  files().write(smallPath(id), file);

export const removeWorkSmall = (id: string) => files().remove(smallPath(id));

const SMALL = `${LIBRARY}/small.json`;

export const readWorkSmalls = (): Promise<LibraryRead<SmallCopies>> =>
  readLibraryFile(SMALL, isRecord, (raw) => raw as SmallCopies, {});

export const writeWorkSmalls = (small: SmallCopies) =>
  files().write(SMALL, JSON.stringify(small));
