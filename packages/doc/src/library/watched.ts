import { isObject, isString } from './library';

/*
 * Lightroom's Auto Import: folders the app looks in for photos that come
 * there, each brought into Recent once, when it is all there. What was seen
 * is kept, so one taken out of Recent doesn't come back. Pure.
 */

export type WatchedFolder = {
  id: string;
  folder: { id: string; name: string };
  /** Its folders too. */
  subfolders: boolean;
  /** Looked in now; off, what comes meanwhile comes in once it is on again. */
  on: boolean;
  /** A develop preset's name, and how much of it, %. */
  preset: string | null;
  amount: number;
  /** The collection they go in, by its id. */
  collection: string | null;
  keywords: string[];
  /** The paths in it that came in, or were passed by. */
  seen: string[];
};

/** What a person sets of one. */
export type WatchSettings = Pick<
  WatchedFolder,
  'subfolders' | 'on' | 'preset' | 'amount' | 'collection' | 'keywords'
>;

export const WATCH_SETTINGS: WatchSettings = {
  subfolders: true,
  on: true,
  preset: null,
  amount: 100,
  collection: null,
  keywords: [],
};

const strings = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter(isString) : [];

/** The folders as kept on the device; what doesn't read is left out. */
export function readWatched(raw: unknown): WatchedFolder[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((each): WatchedFolder[] => {
    if (!isObject(each) || !isString(each.id) || !isObject(each.folder)) {
      return [];
    }
    const { id, name } = each.folder;
    if (!isString(id) || !isString(name)) return [];
    const { amount } = each;
    return [
      {
        id: each.id,
        folder: { id, name },
        subfolders: each.subfolders !== false,
        on: each.on !== false,
        preset: isString(each.preset) ? each.preset : null,
        amount: typeof amount === 'number' && amount >= 0 ? amount : 100,
        collection: isString(each.collection) ? each.collection : null,
        keywords: strings(each.keywords),
        seen: strings(each.seen),
      },
    ];
  });
}

/** A file as it was found in the folder. */
export type FolderFile = { path: string; size: number; modified: number };

/** A file that isn't known to be whole: as it was, and since when. */
export type ArrivingFile = { size: number; modified: number; since: number };

/** A file that stays as it is for this long is taken to be whole. */
export const WHOLE_MS = 700;
/** One last changed longer ago than this was put there whole. */
const OLD_MS = 2000;

/**
 * What is new in a folder since it was last looked in: those that are whole
 * (`ready`), those that may still be being written, to be looked at again
 * (`arriving`), and the paths seen whose files are gone (`left`: another
 * photo by that name is a new one). `now` is when it is, as files say it.
 */
export function arrivalsIn({
  files,
  seen,
  arriving,
  now,
}: {
  files: readonly FolderFile[];
  seen: ReadonlySet<string>;
  arriving: ReadonlyMap<string, ArrivingFile>;
  now: number;
}): { ready: string[]; arriving: Map<string, ArrivingFile>; left: string[] } {
  const ready: string[] = [];
  const still = new Map<string, ArrivingFile>();
  const here = new Set<string>();
  for (const { path, size, modified } of files) {
    here.add(path);
    if (seen.has(path)) continue;
    const before = arriving.get(path);
    const same = before?.size === size && before.modified === modified;
    const since = same ? before.since : now;
    const isWhole = same
      ? now - since >= WHOLE_MS
      : !before && now - modified > OLD_MS;
    if (size > 0 && isWhole) ready.push(path);
    else still.set(path, { size, modified, since });
  }
  return {
    ready,
    arriving: still,
    // An empty folder may be a disk that isn't in yet: nothing of it is forgotten.
    left: files.length ? [...seen].filter((path) => !here.has(path)) : [],
  };
}
