import {
  type ArrivingFile,
  arrivalsIn,
  WATCH_SETTINGS,
  type WatchedFolder,
  type WatchSettings,
  WHOLE_MS,
} from '@photo/doc';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import {
  changeWatched,
  loadWatched,
  THUMB_BOX,
  useWatchedStore,
  worksKept,
} from '../../../entities/work';
import { PHOTO_EXTENSIONS } from '../../../features/open-photo';
import {
  collectPhotos,
  developPreset,
  photoCollections,
} from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { watchedFolders } from '../../../shared/platform';
import { lookAt } from '../lib/look';
import { importPhotos } from './import-photos';

/*
 * Lightroom's Auto Import: the folders the person has watched are looked in
 * as they change, and as the app starts, and what came there is brought in
 * once it is whole, with the folder's preset, keywords and collection. The
 * files stay where they are, whatever else is in the folder.
 */

/** What of a folder can be said now. */
export type WatchState = {
  state: 'here' | 'missing' | 'needs-permission';
  /** Photos coming in, or not whole yet. */
  coming: number;
};

export const useWatchStates = create<{
  states: Readonly<Record<string, WatchState>>;
}>()(() => ({ states: {} }));

const say = (id: string, state: WatchState | null) =>
  useWatchStates.setState(({ states }) => {
    const { [id]: _, ...rest } = states;
    return { states: state ? { ...rest, [id]: state } : rest };
  });

/** A folder is looked in this often though nothing was heard of it: some disks say nothing. */
const LOOK_MS = 20_000;
/** As long as no file can be larger when it is looked at again. */
const AGAIN_MS = WHOLE_MS / 2;

/** One import at a time, whichever folder it is of. */
let importing: Promise<unknown> = Promise.resolve();

/** A preset that is gone is said once a visit. */
const told = new Set<string>();

type Watch = { look(): void; stop(): void };

/** Brings photos of a folder in; the paths done with, and those that weren't whole or can't be read. */
async function bringIn(
  { folder, preset, amount, keywords, collection }: WatchedFolder,
  paths: readonly string[],
): Promise<{ done: string[]; later: string[]; unread: string[] }> {
  const folders = watchedFolders();
  const pathOf = new Map<File, string>();
  const later: string[] = [];
  const unread = new Set<string>();
  async function* files() {
    for (const path of paths) {
      const file = await folders?.open(folder.id, path);
      if (!file) {
        later.push(path);
        continue;
      }
      pathOf.set(file, path);
      yield file;
    }
  }
  const isPreset = preset && (await developPreset(preset).catch(() => null));
  if (preset && !isPreset && !told.has(preset)) {
    told.add(preset);
    toast.add({
      type: 'warning',
      title: translate('The preset {name} is gone', { name: preset }),
      description: translate('Photos of {folder} come in without it.', {
        folder: folder.name,
      }),
    });
  }
  const { imported, stopped } = await importPhotos(files(), {
    ...(isPreset ? { preset: preset ?? undefined, amount } : {}),
    ...(keywords.length ? { info: { addKeywords: keywords } } : {}),
    look: (file) =>
      lookAt(file, THUMB_BOX).catch((error) => {
        unread.add(pathOf.get(file) ?? '');
        throw error;
      }),
  });
  const ids = imported.map(({ id }) => id);
  if (ids.length && collection) {
    const all = await photoCollections();
    if (all.some(({ id }) => id === collection)) {
      await collectPhotos(collection, ids);
    }
  }
  if (ids.length) {
    toast.add({
      type: 'success',
      title:
        ids.length === 1
          ? translate('1 photo came in from {folder}', { folder: folder.name })
          : translate('{count} photos came in from {folder}', {
              count: ids.length,
              folder: folder.name,
            }),
    });
  }
  const handed = [...pathOf.values()];
  return {
    // The device kept no more of them: they are tried again another time.
    done: stopped ? [] : handed.filter((path) => !unread.has(path)),
    later,
    unread: [...unread],
  };
}

function startWatch(id: string): Watch {
  const folders = watchedFolders();
  let arriving = new Map<string, ArrivingFile>();
  /** Those that couldn't be read, as they were: looked at again once they change. */
  const unread = new Map<string, string>();
  let isLooking = false;
  let isAsked = false;
  let isOver = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let stopHearing: (() => void) | null = null;

  const mine = () =>
    useWatchedStore.getState().watched?.find((each) => each.id === id);
  const later = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(look, ms);
  };

  async function once() {
    const watched = mine();
    if (!watched?.on || !folders || !worksKept()) return;
    const files = await folders.files(watched.folder.id, {
      extensions: PHOTO_EXTENSIONS,
      subfolders: watched.subfolders,
    });
    if (isOver) return;
    if (!files) {
      const state = await folders.state(watched.folder.id);
      say(id, { state, coming: 0 });
      return;
    }
    const stamp = new Map(
      files.map(({ path, size, modified }) => [path, `${size}:${modified}`]),
    );
    const isUnread = (path: string) => unread.get(path) === stamp.get(path);
    const seen = new Set(watched.seen);
    const found = arrivalsIn({
      files: files.filter(({ path }) => !isUnread(path)),
      seen,
      arriving,
      now: Date.now(),
    });
    arriving = found.arriving;
    // One that can't be read is there all the same.
    const left = found.left.filter((path) => !stamp.has(path));
    say(id, {
      state: 'here',
      coming: found.ready.length + arriving.size,
    });
    let done: string[] = [];
    if (found.ready.length) {
      const work = importing.then(() => bringIn(watched, found.ready));
      importing = work.catch(() => {});
      const came = await work;
      done = came.done;
      for (const path of came.unread) {
        unread.set(path, stamp.get(path) ?? '');
      }
      for (const path of came.later) {
        const file = files.find((each) => each.path === path);
        if (file) arriving.set(path, { ...file, since: Date.now() });
      }
    }
    if (done.length || left.length) {
      const gone = new Set(left);
      await changeWatched((all) =>
        all.map((each) =>
          each.id === id
            ? {
                ...each,
                seen: [...each.seen.filter((path) => !gone.has(path)), ...done],
              }
            : each,
        ),
      );
    }
    if (isOver) return;
    say(id, { state: 'here', coming: arriving.size });
    if (arriving.size) later(AGAIN_MS);
  }

  function look() {
    if (isOver) return;
    if (isLooking) {
      isAsked = true;
      return;
    }
    isLooking = true;
    isAsked = false;
    later(LOOK_MS);
    void once()
      .catch(() => {
        // The device failed it: it is looked in again in a while.
      })
      .finally(() => {
        isLooking = false;
        if (isAsked) look();
      });
  }

  const watched = mine();
  if (watched && folders) {
    stopHearing = folders.watch(watched.folder.id, look);
  }
  look();
  return {
    look,
    stop() {
      isOver = true;
      if (timer) clearTimeout(timer);
      stopHearing?.();
      say(id, null);
    },
  };
}

const watches = new Map<string, Watch>();

/** Watches what is kept to be watched, and no other. */
function follow(watched: readonly WatchedFolder[] | null) {
  const on = new Set(
    worksKept() ? watched?.flatMap((each) => (each.on ? each.id : [])) : [],
  );
  for (const [id, watch] of watches) {
    if (on.has(id)) continue;
    watch.stop();
    watches.delete(id);
  }
  for (const id of on) if (!watches.has(id)) watches.set(id, startWatch(id));
}

/** Looks in the watched folders for as long as the app is open. Returns the stop. */
export function startWatchedFolders(): () => void {
  if (!watchedFolders()) return () => {};
  const stop = useWatchedStore.subscribe(({ watched }) => follow(watched));
  void loadWatched()
    .then(follow)
    .catch(() => {});
  return () => {
    stop();
    for (const watch of watches.values()) watch.stop();
    watches.clear();
  };
}

/** A folder the person picked to be watched, and how many photos are in it now. */
export type FolderToWatch = {
  folder: { id: string; name: string };
  photos: number;
};

/** Asks for a folder to watch; null when they cancel. Call it on a click. */
export async function pickFolderToWatch(): Promise<FolderToWatch | null> {
  const folders = watchedFolders();
  const folder = await folders?.pick();
  if (!folders || !folder) return null;
  const files = await folders.files(folder.id, {
    extensions: PHOTO_EXTENSIONS,
    subfolders: true,
  });
  return { folder, photos: files?.length ?? 0 };
}

/**
 * Watches a folder from now on: what is in it already comes in too when
 * `bring`, else only what comes after. One watched already takes the new
 * settings. Returns its id.
 */
export async function watchFolder(
  folder: { id: string; name: string },
  { bring, ...settings }: Partial<WatchSettings> & { bring: boolean },
): Promise<string> {
  const files = bring
    ? []
    : await watchedFolders()?.files(folder.id, {
        extensions: PHOTO_EXTENSIONS,
        subfolders: true,
      });
  const seen = (files ?? []).map(({ path }) => path);
  const known = (await loadWatched()).find(
    (each) => each.folder.id === folder.id,
  );
  const id = known?.id ?? crypto.randomUUID();
  await changeWatched((all) =>
    known
      ? all.map((each) => (each.id === id ? { ...each, ...settings } : each))
      : [...all, { ...WATCH_SETTINGS, ...settings, id, folder, seen }],
  );
  watches.get(id)?.look();
  return id;
}

/** Sets how a watched folder's photos come in, or stops looking in it a while (`on`). */
export async function setWatched(id: string, change: Partial<WatchSettings>) {
  await changeWatched((all) =>
    all.map((each) => (each.id === id ? { ...each, ...change } : each)),
  );
  watches.get(id)?.look();
}

/** Watches a folder no more; what came in stays. */
export async function unwatchFolder(id: string) {
  const gone = (await loadWatched()).find((each) => each.id === id);
  await changeWatched((all) => all.filter((each) => each.id !== id));
  if (gone) await watchedFolders()?.forget(gone.folder.id);
}

/** Has the person let a folder be read again. Call it on a click. */
export async function allowWatched(id: string) {
  const watched = (await loadWatched()).find((each) => each.id === id);
  if (!watched) return;
  if (await watchedFolders()?.allow(watched.folder.id)) watches.get(id)?.look();
}
