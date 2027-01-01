import {
  type LibraryLists,
  NO_PEOPLE,
  readCollections,
  readKeywordList,
  readPeople,
  readStacks,
} from '@photo/doc';

import {
  readWorkRecord,
  type SmallCopies,
  type WorkRecord,
} from '../../../entities/work';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { listZip, readZipped, type ZipListing } from '../../../shared/lib/zip';

/*
 * A library, or some photos of it, as one file (Lightroom's Export as
 * Catalog): a ZIP of
 *   photos.json        which it is, its works' ids, the lists about them,
 *                      their small copies, where the photos' files are
 *                      beside it
 *   works/<id>/work.json  each work's record
 *   works/<id>/<path>     its other files, as on the device
 * Never the photos themselves: those the person wants along go beside it,
 * as files of their own.
 */

export const PHOTOS_FILE = '.toollyst-photos';
export const TOLD = 'photos.json';
const VERSION = 1;
/** How many works are read at once. */
const AT_ONCE = 32;

/** What the file says of itself. */
export type Told = {
  version: number;
  /** When it was made. */
  at: number;
  works: string[];
  lists: LibraryLists;
  small: SmallCopies;
  /** Where each of the photos put beside it is, by its reference there. */
  beside: Record<string, string>;
};

export const toldOf = (what: Omit<Told, 'version'>): Told => ({
  version: VERSION,
  ...what,
});

/** A file read: what it says, and a way to its works. */
export type PhotosFile = Omit<Told, 'works' | 'version'> & {
  records: WorkRecord[];
  /** The other files of a work (those `wanted`), by their paths in its folder. */
  filesOf: (
    id: string,
    wanted?: (path: string) => boolean,
  ) => Promise<Map<string, Blob>>;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A work's id, one no folder is left by. */
const isId = (id: string) => /^[\w-]+$/.test(id);

const none = () => new Error(translate('It is not a library of photos.'));

/** Reads a library's file. Throws, saying why, when it is none. */
export async function readPhotosFile(file: Blob): Promise<PhotosFile> {
  const listed = await listZip(file).catch(() => {
    throw none();
  });
  const byName = new Map(listed.map((each) => [each.name, each]));
  const json = async (listing: ZipListing | undefined): Promise<unknown> => {
    if (!listing) throw none();
    try {
      return JSON.parse(await (await readZipped(file, listing)).text());
    } catch {
      throw new Error(translate('The file is damaged.'));
    }
  };
  const told = await json(byName.get(TOLD));
  if (!isObject(told) || typeof told.version !== 'number') throw none();
  if (told.version > VERSION) {
    throw new Error(
      translate(
        'It was saved by a newer version of the app. Update the app to open it.',
      ),
    );
  }
  const lists = isObject(told.lists) ? told.lists : {};
  const ids = (Array.isArray(told.works) ? told.works : []).filter(
    (id): id is string => typeof id === 'string' && isId(id),
  );
  const read: WorkRecord[] = [];
  await eachOf(new Set(ids), AT_ONCE, async (id, index) => {
    const record = readWorkRecord(
      await json(byName.get(`works/${id}/work.json`)),
    );
    if (record?.id === id) read[index] = record;
  });
  const records = read.filter(Boolean);
  const folders = new Map<string, ZipListing[]>();
  for (const each of listed) {
    const [root, id] = each.name.split('/');
    if (root !== 'works') continue;
    const its = folders.get(id) ?? [];
    its.push(each);
    folders.set(id, its);
  }
  const small: Record<string, SmallCopies[string]> = {};
  for (const [id, each] of Object.entries(
    isObject(told.small) ? told.small : {},
  )) {
    if (!isObject(each) || typeof each.side !== 'number') continue;
    small[id] = {
      side: each.side,
      bytes: typeof each.bytes === 'number' ? each.bytes : 0,
      ...(each.used === true ? { used: true } : {}),
    };
  }
  return {
    at: typeof told.at === 'number' ? told.at : 0,
    lists: {
      collections: readCollections(lists.collections),
      stacks: readStacks(lists.stacks),
      keywords: readKeywordList(lists.keywords),
      people: isObject(lists.people) ? readPeople(lists.people) : NO_PEOPLE,
    },
    small,
    beside: Object.fromEntries(
      Object.entries(isObject(told.beside) ? told.beside : {}).filter(
        (each): each is [string, string] => typeof each[1] === 'string',
      ),
    ),
    records,
    async filesOf(id, wanted = () => true) {
      const start = `works/${id}/`.length;
      const files = new Map<string, Blob>();
      for (const each of folders.get(id) ?? []) {
        const path = each.name.slice(start);
        if (path && path !== 'work.json' && wanted(path)) {
          files.set(path, await readZipped(file, each));
        }
      }
      return files;
    },
  };
}
