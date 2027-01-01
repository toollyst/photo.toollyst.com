// The Node side of the desktop app's files: what its main process answers
// when the window reads or writes (DesktopFiles). Paths stay inside the
// folder it is given; nothing outside it can be named. Documents (project
// files) are written where the person picked or opened them, and nowhere
// else without asking.
import { randomUUID } from 'node:crypto';
import {
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';

import { movedRoots, type PhotoStamp, type SidecarName } from '@photo/platform';

import { type DesktopFiles, type DiskFile, PART } from '../src/bridge';

export {
  CLAUDE_BUNDLE_ID,
  claudeDesktopPlaces,
  findClaudeDesktop,
} from './claude-desktop';
export { createMachineInfo } from './machine';
export {
  lineKey,
  type MenuItems,
  menuItems,
  sameLines,
} from './menu-items';
export { menuAccelerator, menuAccelerators, windowKey } from './menu-keys';
export { createFolderWriter } from './save-folders';
export { createFolderWatcher } from './watched-folders';

/**
 * A file as it is now with at most a part of it, from byte `from`: what is
 * read is of the very file told of, though another is put in its place
 * meanwhile. Null when it is not the one asked for (`modified`).
 */
async function readPart(
  full: string,
  from: number,
  modified?: number,
): Promise<DiskFile | null> {
  const handle = await open(full, 'r');
  try {
    const { size, mtimeMs } = await handle.stat();
    if (modified !== undefined && mtimeMs !== modified) return null;
    const data = new Uint8Array(Math.max(0, Math.min(PART, size - from)));
    let read = 0;
    while (read < data.length) {
      const { bytesRead } = await handle.read(
        data,
        read,
        data.length - read,
        from + read,
      );
      if (!bytesRead) break;
      read += bytesRead;
    }
    return {
      name: basename(full),
      size,
      modified: mtimeMs,
      data: read === data.length ? data : data.slice(0, read),
    };
  } finally {
    await handle.close();
  }
}

/** The next part of a file opened, from byte `at`; null when it is another by now, or no more of it is there. */
async function nextPart(
  full: string,
  at: number,
  modified: number,
): Promise<Uint8Array | null> {
  const part = await readPart(full, Number(at), modified).catch(() => null);
  return part?.data.length ? part.data : null;
}

export function createDiskFiles(root: string): Omit<
  DesktopFiles,
  'startWrite'
> & {
  /** Starts writing a file in parts, put in its place only when whole. */
  startWrite(path: string): Promise<WholeWrite>;
} {
  const base = resolve(root);
  void clearHalfWritten(base);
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
    async open(path) {
      const full = at(path);
      try {
        return (await stat(full)).isFile() ? await readPart(full, 0) : null;
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    read: async (path, from, modified) => nextPart(at(path), from, modified),
    async size(path) {
      const full = at(path);
      try {
        const info = await stat(full);
        return info.isFile() ? info.size : null;
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    async write(path, data) {
      const full = at(path);
      // One write of a file at a time, in the order asked: the last lands.
      await inOrder(full, async () => {
        await mkdir(dirname(full), { recursive: true });
        await writeWhole(full, data);
      });
    },
    async startWrite(path) {
      const full = at(path);
      await mkdir(dirname(full), { recursive: true });
      return startWhole(full);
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

/** Writes waiting for each file, by path: one at a time each. */
const writing = new Map<string, Promise<unknown>>();

function inOrder<T>(path: string, run: () => Promise<T>): Promise<T> {
  const next = (writing.get(path) ?? Promise.resolve()).then(run, run);
  const done = next.catch(() => undefined);
  writing.set(path, done);
  void done.then(() => {
    if (writing.get(path) === done) writing.delete(path);
  });
  return next;
}

const HALF_WRITTEN = /\.[0-9a-f-]{36}\.writing$/;

/** The files beside others this run is writing now. */
const ours = new Set<string>();

/** A name beside `path` no other write uses. */
const besides = (path: string) => {
  const name = `${path}.${randomUUID()}.writing`;
  ours.add(name);
  return name;
};

/**
 * Removes what earlier runs left half-written in the folder (a crash, a
 * force quit or power loss mid-write): no one can open those files, and they
 * count against the disk. This run's own are left alone.
 */
async function clearHalfWritten(folder: string) {
  const entries = await readdir(folder, {
    recursive: true,
    withFileTypes: true,
  }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isFile() || !HALF_WRITTEN.test(entry.name)) continue;
    const path = join(entry.parentPath, entry.name);
    if (!ours.has(path)) await rm(path, { force: true }).catch(() => undefined);
  }
}

/** A file written in parts, put in its place only when whole. */
export type WholeWrite = {
  /** The next part, after the ones before it. */
  write(part: Uint8Array | string): Promise<void>;
  /** On the disk (fsync), then swapped in for the file it replaces. */
  finish(): Promise<void>;
  /** What was written goes; the file it would replace stays as it was. */
  abort(): Promise<void>;
};

/**
 * Starts writing a whole file, never a half one: beside it first (a name
 * of its own), on the disk (fsync) before it is swapped in, so a crash or
 * power loss leaves the old file or the new one. A part that fails (a full
 * disk most often) takes what was written beside it too.
 */
async function startWhole(path: string, mode?: number): Promise<WholeWrite> {
  const temporary = besides(path);
  let handle: Awaited<ReturnType<typeof open>>;
  try {
    handle = await open(temporary, 'w', mode);
  } catch (error) {
    ours.delete(temporary);
    throw error;
  }
  let over = false;
  const end = async (keep: boolean) => {
    if (over) return;
    over = true;
    try {
      if (keep) await handle.sync();
    } finally {
      await handle.close().catch(() => undefined);
    }
  };
  const drop = async () => {
    await end(false);
    await rm(temporary, { force: true });
    ours.delete(temporary);
  };
  return {
    async write(part) {
      if (over) throw new Error('This file is no longer being written.');
      try {
        // A file handle's writeFile goes on from where the last one ended.
        await handle.writeFile(part);
      } catch (error) {
        await drop();
        throw error;
      }
    },
    async finish() {
      if (over) throw new Error('This file is no longer being written.');
      try {
        await end(true);
        await rename(temporary, path);
        ours.delete(temporary);
      } catch (error) {
        await drop();
        throw error;
      }
    },
    abort: drop,
  };
}

/** Writes a whole file at once, as `startWhole` does in parts. */
async function writeWhole(
  path: string,
  data: Uint8Array | string,
  mode?: number,
) {
  const whole = await startWhole(path, mode);
  await whole.write(data);
  await whole.finish();
}

/** `writeWhole` for the main process's own small files (settings it keeps), at once. */
export function writeWholeSync(path: string, text: string, mode = 0o600) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = besides(path);
  try {
    const fd = openSync(temporary, 'w', mode);
    try {
      writeSync(fd, text);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  } finally {
    ours.delete(temporary);
  }
}

/**
 * Replaces a file of the person's (Export, an agent's save) as `writeWhole`
 * does, so a write that fails (a full disk, a quit) leaves the file they
 * had, never an emptied one. It keeps who may read it. A link the person
 * picked replaces what it points to; with `noLink` a link is refused
 * (ELOOP), as an agent's save into an allowed folder never goes through one.
 */
export async function replaceFile(
  path: string,
  data: Uint8Array,
  options: { noLink?: boolean } = {},
) {
  const whole = await startReplacing(path, options);
  await whole.write(data);
  await whole.finish();
}

/**
 * `replaceFile` in parts, for a file larger than one buffer holds (a
 * window's holds at most about 2 GB): the parts in order, then `finish`;
 * the person's file is replaced only then, and stays as it was on `abort`.
 */
export async function startReplacing(
  path: string,
  { noLink = false }: { noLink?: boolean } = {},
): Promise<WholeWrite> {
  const named = await lstat(path).catch(() => null);
  if (noLink && named?.isSymbolicLink()) {
    throw Object.assign(new Error(`${path} is a link.`), { code: 'ELOOP' });
  }
  const target = named?.isSymbolicLink()
    ? await realpath(path).catch(() => path)
    : path;
  const info = await stat(target).catch(() => null);
  return startWhole(target, info?.isFile() ? info.mode & 0o777 : undefined);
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
    /**
     * Starts writing a document there, its parts sent after (a project can
     * be larger than one buffer holds, RT-188): the write and its path, or
     * null when the person cancels.
     */
    async start(
      fileName: string,
      path: string | null,
    ): Promise<{ whole: WholeWrite; path: string } | null> {
      const target =
        path && known.has(resolve(path)) ? resolve(path) : await pick(fileName);
      if (!target) return null;
      const whole = await startReplacing(target);
      known.add(resolve(target));
      return { whole, path: resolve(target) };
    },
  };
}

/** Where the `.xmp` beside a photo is, or would be: one there is stays as its ending is written. */
async function besidePhoto(
  photo: string,
  name: SidecarName,
): Promise<{ there: string | null; ours: string }> {
  const end = extname(photo);
  const base =
    name === 'instead' ? photo.slice(0, -end.length || undefined) : photo;
  for (const ending of ['.xmp', '.XMP']) {
    const info = await stat(base + ending).catch(() => null);
    if (info?.isFile()) return { there: base + ending, ours: base + ending };
  }
  return { there: null, ours: `${base}.xmp` };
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
  // One write at a time, each of the list as it is then: what is asked while
  // one waits is in it, so a folder of hundreds is a few writes.
  let waiting: Promise<void> | null = null;
  const save = (paths: Set<string>) => {
    waiting ??= inOrder(listFile, async () => {
      waiting = null;
      await mkdir(dirname(listFile), { recursive: true });
      await writeWhole(listFile, JSON.stringify([...paths]));
    });
    return waiting;
  };
  /** Where the file remembered at `path` is; null when it is gone or never was. */
  const found = async (path: string) => {
    const full = resolve(String(path));
    if (!(await load()).has(full)) return null;
    const info = await stat(full).catch(() => null);
    return info?.isFile() ? full : null;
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
    async open(path: string): Promise<DiskFile | null> {
      const full = await found(path);
      return full ? readPart(full, 0).catch(() => null) : null;
    },
    /** Its next part, from byte `at`; null when it is no longer the file opened. */
    async read(
      path: string,
      at: number,
      modified: number,
    ): Promise<Uint8Array | null> {
      const full = await found(path);
      return full ? nextPart(full, at, modified) : null;
    },
    /** Whether it is still there. */
    has: async (path: string) => !!(await found(path)),
    /** Which file is there now; null when it is gone or not remembered. */
    async stamp(path: string): Promise<PhotoStamp | null> {
      const full = await found(path);
      const info = full && (await stat(full).catch(() => null));
      return info
        ? { size: info.size, modified: Math.trunc(info.mtimeMs) }
        : null;
    },
    /**
     * The remembered paths that are gone and have a file beside where the
     * person found the one at `from` (`to`), each with that file's,
     * remembered. Both were remembered from files the person gave: the
     * window names no folder.
     */
    async moved(from: string, to: string): Promise<Record<string, string>> {
      const paths = await load();
      const [was, is] = [resolve(String(from)), resolve(String(to))];
      const all: Record<string, string> = {};
      const roots = paths.has(was) && paths.has(is) && movedRoots(was, is);
      if (!roots) return all;
      // One still there didn't move: its folder is where it was.
      if (await found(was)) return all;
      for (const path of [...paths]) {
        const rest = path.slice(roots.from.length);
        if (path === was || !path.startsWith(roots.from)) continue;
        if (!/^[\\/]/.test(rest) || (await found(path))) continue;
        const next = roots.to + rest;
        const info = await stat(next).catch(() => null);
        if (!info?.isFile()) continue;
        paths.add(next);
        all[path] = next;
      }
      if (Object.keys(all).length) await save(paths);
      return all;
    },
    async forget(path: string) {
      const paths = await load();
      if (paths.delete(resolve(String(path)))) await save(paths);
    },
    /** What is in the `.xmp` beside a remembered photo; null when there is none. */
    async readBeside(path: string, name: SidecarName): Promise<string | null> {
      const full = await found(path);
      const place = full && (await besidePhoto(full, name)).there;
      return place ? readFile(place, 'utf8').catch(() => null) : null;
    },
    /** Writes the `.xmp` beside a remembered photo: no other file, and nowhere else. */
    async writeBeside(path: string, name: SidecarName, text: string) {
      const full = await found(path);
      if (!full) throw new Error('The photo isn’t there.');
      const { there, ours } = await besidePhoto(full, name);
      const whole = await startReplacing(there ?? ours);
      await whole.write(text);
      await whole.finish();
    },
  };
}
