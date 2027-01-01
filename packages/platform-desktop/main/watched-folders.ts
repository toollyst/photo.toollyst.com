import { type FSWatcher, watch } from 'node:fs';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

import {
  endsInNothing,
  inPickedFolder,
  WATCHED_TAIL,
  type WatchedFile,
} from '@photo/platform';

import { writeWholeSync } from './index';

/** How many files are asked about at once. */
const AT_ONCE = 64;
/** A change is said once things are still for so long, and at least every so often. */
const STILL_MS = 120;
const OFTEN_MS = 400;
/** A folder whose watch ended (its disk was taken out) is tried again this often. */
const AGAIN_MS = 3000;

/**
 * Folders the person picked for the app to watch (WatchedFolders), kept in
 * `listFile` across launches. The window never names one on its own: it
 * lists and opens only what is in a folder `pick` (the system's dialog)
 * gave.
 */
export function createFolderWatcher({
  listFile,
  pick,
  remember,
}: {
  listFile: string;
  /** Asks the person for a folder; null when they cancel. */
  pick: () => Promise<string | null>;
  /** Lets the window open a photo of a watched folder again later; where it is. */
  remember: (path: string) => Promise<string | null>;
}) {
  let kept: Promise<Set<string>> | null = null;
  const picked = () => {
    kept ??= readFile(listFile, 'utf8').then(
      (text) => {
        const list: unknown = JSON.parse(text);
        return new Set(
          Array.isArray(list)
            ? list.filter((each): each is string => typeof each === 'string')
            : [],
        );
      },
      () => new Set<string>(),
    );
    return kept;
  };
  const save = (folders: ReadonlySet<string>) =>
    writeWholeSync(listFile, JSON.stringify([...folders]));
  const isThere = async (folder: string) =>
    (await picked()).has(folder) &&
    !!(await stat(folder).catch(() => null))?.isDirectory();

  return {
    async pick(): Promise<string | null> {
      const path = await pick();
      if (path === null) return null;
      const folder = resolve(path);
      const folders = await picked();
      if (!folders.has(folder)) {
        folders.add(folder);
        save(folders);
      }
      return folder;
    },
    has: isThere,
    async files(
      folder: string,
      options: { extensions: string[]; subfolders: boolean },
    ): Promise<WatchedFile[] | null> {
      if (!(await isThere(folder))) return null;
      const paths: string[] = [];
      const list = async (inside: string) => {
        const entries = await readdir(join(folder, inside), {
          withFileTypes: true,
        });
        for (const entry of entries) {
          const path = inside ? `${inside}/${entry.name}` : entry.name;
          if (entry.isDirectory()) {
            if (options.subfolders && !entry.name.startsWith('.')) {
              // One it may not look in has none it can bring.
              await list(path).catch(() => {});
            }
          } else if (inPickedFolder(`folder/${path}`, options)) {
            paths.push(path);
          }
        }
      };
      try {
        await list('');
      } catch {
        return null;
      }
      const files: WatchedFile[] = [];
      for (let at = 0; at < paths.length; at += AT_ONCE) {
        const infos = await Promise.all(
          paths.slice(at, at + AT_ONCE).map(async (path) => {
            const info = await stat(join(folder, path)).catch(() => null);
            return info?.isFile()
              ? { path, size: info.size, modified: Math.trunc(info.mtimeMs) }
              : null;
          }),
        );
        for (const info of infos) if (info) files.push(info);
      }
      return files;
    },
    /** Where one of its photos is, when it is all there: the window may open it from now on. */
    async ready(folder: string, path: string): Promise<string | null> {
      if (!(await picked()).has(folder)) return null;
      const full = resolve(folder, path);
      const root = folder.endsWith(sep) ? folder : folder + sep;
      if (!full.startsWith(root)) return null;
      try {
        // Windows lets no one open a file that is still being copied.
        const file = await open(full, 'r');
        try {
          const info = await file.stat();
          if (!info.isFile() || !info.size) return null;
          const tail = new Uint8Array(Math.min(WATCHED_TAIL, info.size));
          await file.read(tail, 0, tail.length, info.size - tail.length);
          if (endsInNothing(tail)) return null;
        } finally {
          await file.close();
        }
      } catch {
        return null;
      }
      return remember(full);
    },
    /** Says when something in it changed, a few changes at a time, until stopped. */
    watch(folder: string, changed: () => void): () => void {
      let watching: FSWatcher | null = null;
      let still: ReturnType<typeof setTimeout> | null = null;
      let first = 0;
      let isOver = false;
      const say = () => {
        still = null;
        first = 0;
        if (!isOver) changed();
      };
      const heard = () => {
        const now = Date.now();
        first ||= now;
        if (still) clearTimeout(still);
        still = setTimeout(
          say,
          Math.max(0, Math.min(STILL_MS, first + OFTEN_MS - now)),
        );
      };
      const end = () => {
        watching?.close();
        watching = null;
      };
      const begin = async () => {
        if (watching || isOver || !(await isThere(folder))) return;
        if (watching || isOver) return;
        try {
          watching = watch(folder, { recursive: true }, heard);
          watching.on('error', end);
        } catch {
          // No watch here (some network disks): whoever asked looks now and then.
        }
      };
      void begin();
      const again = setInterval(async () => {
        if (!watching) {
          await begin();
          if (watching) heard();
        } else if (!(await isThere(folder))) {
          end();
          heard();
        }
      }, AGAIN_MS);
      return () => {
        isOver = true;
        clearInterval(again);
        if (still) clearTimeout(still);
        end();
      };
    },
    async forget(folder: string) {
      const folders = await picked();
      if (folders.delete(folder)) save(folders);
    },
  };
}
