import {
  fittedFileName,
  type LibraryLists,
  listsOf,
  NO_PEOPLE,
} from '@photo/doc';
import type { PhotoRef, SaveFolder } from '@photo/platform';

import {
  loadCollections,
  loadKeywordList,
  loadPeople,
  loadSmall,
  loadStacks,
  loadWorks,
  readWholeWork,
  readWorkRecordOf,
  type WorkRecord,
} from '../../../entities/work';
import { worksWritten } from '../../../features/works';
import { eachOf } from '../../../shared/lib/each-of';
import { createZip, type ZipEntry } from '../../../shared/lib/zip';
import { photoSources, saveFolders, saver } from '../../../shared/platform';
import { PHOTOS_FILE, TOLD, toldOf } from '../lib/file';

/*
 * Photos of Recent, with all that was done to them and said of them, in
 * one file for another device (Lightroom's Export as Catalog).
 */

/** How many works are read at once. */
const AT_ONCE = 32;

export type WriteOptions = {
  /** Which works; every one when null. */
  ids?: readonly string[] | null;
  /** The names and faces of the people in them too. */
  people?: boolean;
  /** A folder the photos themselves are put in beside the file; null: the file alone, saved. */
  folder?: SaveFolder | null;
  signal?: AbortSignal;
  /** How many works, then photos, are done of how many. */
  onDone?: (done: number, total: number) => void;
};

export type Written = {
  count: number;
  /** Names of photos that aren't where they were, so not put beside it. */
  missing: string[];
  name: string;
};

/** "Toollyst photos 2026-12-31", or the same with a number where the folder has one. */
async function freeBase(folder: SaveFolder | null): Promise<string> {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  const base = `Toollyst photos ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
  const folders = saveFolders();
  if (!folder || !folders) return base;
  const there = new Set(
    (await folders.names(folder)).map((each) => each.toLowerCase()),
  );
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (
      !there.has(`${name}${PHOTOS_FILE}`.toLowerCase()) &&
      !(await folders.names(folder, name)).length
    ) {
      return name;
    }
  }
}

/** The photos' own files put in a folder, each by its name: where each is, by its reference. */
async function putBeside(
  records: readonly WorkRecord[],
  folder: SaveFolder,
  base: string,
  done: (count: number, total: number) => void,
  signal: AbortSignal | undefined,
) {
  const names = new Map<PhotoRef, string>();
  for (const { source, linked } of records) {
    if (source.kind === 'file' && source.ref)
      names.set(source.ref, source.name);
    for (const { ref, name } of Object.values(linked)) {
      if (!names.has(ref)) names.set(ref, name);
    }
  }
  const beside: Record<string, string> = {};
  const missing: string[] = [];
  const taken = new Map<string, number>();
  let count = 0;
  for (const [ref, called] of names) {
    if (signal?.aborted) break;
    const found = await photoSources()
      .open(ref)
      .catch(() => null);
    if (found instanceof File) {
      const name = fittedFileName(found.name);
      // Two of a name go in folders of their own, so each keeps it.
      const times = (taken.get(name.toLowerCase()) ?? 0) + 1;
      taken.set(name.toLowerCase(), times);
      const path = `${base}/${times > 1 ? `${times}/` : ''}${name}`;
      await saveFolders()?.write(folder, path, found);
      beside[ref] = path;
    } else missing.push(called);
    done(++count, names.size);
  }
  return { beside, missing };
}

/** The file of these works, made whole. */
export async function photosFile({
  ids = null,
  people = true,
  signal,
  onDone,
  folder = null,
}: WriteOptions = {}): Promise<Written & { file: Blob }> {
  await worksWritten();
  const wanted = ids ?? (await loadWorks()).map((work) => work.id);
  const only = ids && new Set(ids);
  const base = await freeBase(folder);
  const made: { record: WorkRecord; entries: ZipEntry[] }[] = [];
  let done = 0;
  await eachOf(new Set(wanted), AT_ONCE, async (id, index) => {
    if (signal?.aborted) return;
    const record = await readWorkRecordOf(id);
    if (record) {
      const files = await readWholeWork(record);
      made[index] = {
        record,
        entries: [
          {
            name: `works/${id}/work.json`,
            blob: new Blob([JSON.stringify(record)]),
          },
          ...[...files].map(([path, blob]) => ({
            name: `works/${id}/${path}`,
            blob,
          })),
        ],
      };
    }
    onDone?.(++done, wanted.length);
  });
  const works = made.filter(Boolean);
  const records = works.map(({ record }) => record);
  const [collections, stacks, keywords, named, small] = await Promise.all([
    loadCollections(),
    loadStacks(),
    loadKeywordList(),
    people ? loadPeople() : NO_PEOPLE,
    loadSmall(),
  ]);
  const all: LibraryLists = { collections, stacks, keywords, people: named };
  const put = folder
    ? await putBeside(
        records,
        folder,
        base,
        (count, total) => onDone?.(count, total),
        signal,
      )
    : { beside: {}, missing: [] };
  signal?.throwIfAborted();
  const told = toldOf({
    at: Date.now(),
    works: records.map(({ id }) => id),
    lists: only ? listsOf(all, only) : all,
    small: Object.fromEntries(
      records.flatMap(({ id }) => (small[id] ? [[id, small[id]]] : [])),
    ),
    beside: put.beside,
  });
  const file = await createZip([
    { name: TOLD, blob: new Blob([JSON.stringify(told)]) },
    ...works.flatMap(({ entries }) => entries),
  ]);
  return {
    file,
    count: works.length,
    missing: put.missing,
    name: `${base}${PHOTOS_FILE}`,
  };
}

/** Makes the file and saves it, in the folder when one is given. Null when the person changed their mind where. */
export async function savePhotosFile(
  options: WriteOptions,
): Promise<Written | null> {
  const { file, ...written } = await photosFile(options);
  const { folder } = options;
  if (folder) await saveFolders()?.write(folder, written.name, file);
  else if ((await saver().save(file, written.name)) === false) return null;
  return written;
}

/** How many bytes the photos themselves are, as last seen. */
export async function photosSize(ids: readonly string[] | null) {
  const only = ids && new Set(ids);
  const sizes = new Map<string, number>();
  for (const { id, source } of await loadWorks()) {
    if (only && !only.has(id)) continue;
    if (source.kind === 'file' && source.ref) {
      sizes.set(source.ref, source.size ?? 0);
    }
  }
  return [...sizes.values()].reduce((sum, size) => sum + size, 0);
}
