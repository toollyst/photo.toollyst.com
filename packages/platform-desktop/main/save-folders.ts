import { mkdir, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { type PhotoStamp, savePath } from '@photo/platform';

import { startReplacing, type WholeWrite, writeWholeSync } from './index';

/**
 * Folders the person picked for an export's files (SaveFolders), kept in
 * `listFile` across launches. The window never names one on its own: it
 * writes only in a folder `pick` (the system's dialog) gave, and only a
 * file of it, or of a folder in it.
 */
export function createFolderWriter({
  listFile,
  pick,
}: {
  listFile: string;
  /** Asks the person for a folder; null when they cancel. */
  pick: () => Promise<string | null>;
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
  const allowed = async (folder: string) => {
    if (!(await picked()).has(folder)) {
      throw new Error('This folder was not picked.');
    }
    return folder;
  };
  return {
    async pick(): Promise<string | null> {
      const path = await pick();
      if (path === null) return null;
      const folder = resolve(path);
      const folders = await picked();
      if (!folders.has(folder)) {
        folders.add(folder);
        writeWholeSync(listFile, JSON.stringify([...folders]));
      }
      return folder;
    },
    async has(folder: string): Promise<boolean> {
      if (!(await picked()).has(folder)) return false;
      const info = await stat(folder).catch(() => null);
      return !!info?.isDirectory();
    },
    async names(folder: string, inside: string | null): Promise<string[]> {
      const root = await allowed(folder);
      const at = inside === null ? root : join(root, ...savePath(inside));
      const entries = await readdir(at, { withFileTypes: true }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return [];
          throw error;
        },
      );
      return entries.flatMap((entry) =>
        entry.isDirectory() ? [] : entry.name,
      );
    },
    /** Which file is there now; null when none is. */
    async stamp(folder: string, path: string): Promise<PhotoStamp | null> {
      const root = await allowed(folder);
      const info = await stat(join(root, ...savePath(path))).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
          throw error;
        },
      );
      return info?.isFile()
        ? { size: info.size, modified: info.mtimeMs }
        : null;
    },
    /** Starts writing a file there, its folder made: in its place once it is whole. */
    async start(folder: string, path: string): Promise<WholeWrite> {
      const root = await allowed(folder);
      const parts = savePath(path);
      const place = join(root, ...parts);
      await mkdir(dirname(place), { recursive: true });
      return startReplacing(place);
    },
    /** Where a file of it is on the disk, to show. */
    async placeOf(folder: string, path: string | null): Promise<string> {
      const root = await allowed(folder);
      return path === null ? root : join(root, ...savePath(path));
    },
  };
}
