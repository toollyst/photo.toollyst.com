// The Node side of the desktop app's files: what its main process answers
// when the window reads or writes (DesktopFiles). Paths stay inside the
// folder it is given; nothing outside it can be named. Documents (project
// files) are written where the person picked or opened them, and nowhere
// else without asking.
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve, sep } from 'node:path';

import type { DesktopFiles, DiskPhoto } from '../src/bridge';

export {
  CLAUDE_BUNDLE_ID,
  claudeDesktopPlaces,
  findClaudeDesktop,
} from './claude-desktop';
export {
  createGeneratorHost,
  type GeneratorHostOptions,
  type NativeRuntime,
  runtimeFor,
  SD_CPP_RUNTIMES,
  type ServerCommand,
  unzip,
} from './generator';
export { GENERATOR_MODELS } from './generator-models';
export { menuAccelerator, menuAccelerators } from './menu-keys';

export function createDiskFiles(root: string): DesktopFiles {
  const base = resolve(root);
  const at = (path: string) => {
    const parts = path.split('/').filter(Boolean);
    if (parts.some((part) => part === '..' || part.includes('\\'))) {
      throw new Error(`Not a path in the data folder: ${path}`);
    }
    const full = resolve(base, ...parts);
    if (full !== base && !full.startsWith(base + sep)) {
      throw new Error(`Not a path in the data folder: ${path}`);
    }
    return full;
  };
  const missing = (error: unknown) =>
    (error as NodeJS.ErrnoException).code === 'ENOENT' ||
    (error as NodeJS.ErrnoException).code === 'ENOTDIR';

  const size = async (path: string): Promise<number> => {
    const info = await stat(path);
    if (!info.isDirectory()) return info.size;
    let total = 0;
    for (const name of await readdir(path))
      total += await size(join(path, name));
    return total;
  };

  return {
    async read(path) {
      try {
        return new Uint8Array(await readFile(at(path)));
      } catch (error) {
        if (
          missing(error) ||
          (error as NodeJS.ErrnoException).code === 'EISDIR'
        ) {
          return null;
        }
        throw error;
      }
    },
    async write(path, data) {
      const full = at(path);
      await mkdir(dirname(full), { recursive: true });
      // A whole file, never a half one: write beside it, then swap.
      const temporary = `${full}.writing`;
      await writeFile(temporary, data);
      await rename(temporary, full);
    },
    async remove(path) {
      await rm(at(path), { recursive: true, force: true });
    },
    async folders(path) {
      try {
        const entries = await readdir(at(path), { withFileTypes: true });
        return entries
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name);
      } catch (error) {
        if (missing(error)) return [];
        throw error;
      }
    },
    async usage() {
      try {
        return await size(base);
      } catch (error) {
        if (missing(error)) return 0;
        throw error;
      }
    },
  };
}

/** Writes a whole file, never a half one: beside it first, then swapped in. */
async function writeWhole(path: string, data: Uint8Array) {
  const temporary = `${path}.writing`;
  await writeFile(temporary, data);
  await rename(temporary, path);
}

/**
 * Where the window may save documents (DesktopBridge.saveDocument): a path
 * the person picked in the save dialog or opened is written again without
 * asking; anything else goes through `pick` (the save dialog), so the
 * window never names a place on its own.
 */
export function createDocumentWriter({
  pick,
}: {
  /** Asks the person where to save; null when they cancel. */
  pick: (fileName: string) => Promise<string | null>;
}) {
  const known = new Set<string>();
  return {
    /** A document the person opened: it may be saved back there. */
    allow(path: string) {
      known.add(resolve(path));
    },
    async save(
      fileName: string,
      data: Uint8Array,
      path: string | null,
    ): Promise<string | null> {
      const target =
        path && known.has(resolve(path)) ? resolve(path) : await pick(fileName);
      if (!target) return null;
      await writeWhole(target, data);
      known.add(resolve(target));
      return resolve(target);
    },
  };
}

/**
 * Where the person's photos are on disk (PhotoSources): paths the window may
 * open again, kept in `listFile` across launches. The window never names a
 * path on its own: a path is remembered only when the preload script read
 * it from a file the person dropped or picked (`picked`), or the app was
 * asked to open it (`opened`, told by `opened()`). Nothing else is read.
 */
export function createPhotoKeeper(listFile: string) {
  const opened = new Set<string>();
  let kept: Promise<Set<string>> | null = null;
  const load = () => {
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
  const save = async (paths: Set<string>) => {
    await mkdir(dirname(listFile), { recursive: true });
    await writeWhole(
      listFile,
      new TextEncoder().encode(JSON.stringify([...paths])),
    );
  };
  return {
    /** A photo the app was asked to open: the window may remember it. */
    opened(path: string) {
      opened.add(resolve(path));
    },
    /** Remembers a photo's path; null when the window may not name it. */
    async remember(
      path: string,
      how: 'picked' | 'opened',
    ): Promise<string | null> {
      if (typeof path !== 'string' || !path) return null;
      const full = resolve(path);
      if (how === 'opened' && !opened.has(full)) return null;
      const paths = await load();
      if (!paths.has(full)) {
        paths.add(full);
        await save(paths);
      }
      return full;
    },
    /** The photo as it is now, or null when it is gone or not remembered. */
    async open(path: string): Promise<DiskPhoto | null> {
      const full = resolve(String(path));
      if (!(await load()).has(full)) return null;
      try {
        const info = await stat(full);
        if (!info.isFile()) return null;
        return {
          name: basename(full),
          data: new Uint8Array(await readFile(full)),
          modified: info.mtimeMs,
        };
      } catch {
        return null;
      }
    },
    async forget(path: string) {
      const paths = await load();
      if (paths.delete(resolve(String(path)))) await save(paths);
    },
  };
}
