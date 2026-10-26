// Files an agent asks for, with the app in between (docs/agent-parity.md §4):
// agents never touch paths themselves. Inside the folders the person gave an
// agent, the app reads and writes at once; anywhere else the person decides
// in the system's open or save dialog. Paths are resolved (~, symlinks)
// before they are checked, so nothing reaches outside a folder.
import { mkdirSync, readFileSync } from 'node:fs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir, totalmem } from 'node:os';
import nodePath, { basename, dirname, extname, join } from 'node:path';

import type { AgentFileData, AgentFolder } from '@photo/platform';
import { byPath, inPickedFolder } from '@photo/platform';
import {
  startReplacing,
  type WholeWrite,
  writeWholeSync,
} from '@photo/platform-desktop/main';
import { type BrowserWindow, dialog } from 'electron';

import { absolutePath, insidePath } from './agent-paths';
import { fileFits } from './file-size';
import { HIDDEN } from './hidden';

const TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

/** "~/Pictures/a.jpg" → "/Users/me/Pictures/a.jpg"; a relative path is refused. */
const absolute = (path: string) =>
  absolutePath(path, { home: homedir(), paths: nodePath });

const inside = (child: string, parent: string) =>
  insidePath(child, parent, nodePath);

export function createAgentFiles({
  dataFolder,
  nameOf,
  window,
  allowPhoto,
}: {
  dataFolder: string;
  /** The agent's name, for the dialogs. */
  nameOf: (agentId: string) => string;
  /** The window to put the dialogs on, brought to the front. */
  window: () => BrowserWindow | null;
  /** A file read may be opened again from where it is (a work refers to it). */
  allowPhoto: (path: string) => void;
}) {
  const file = join(dataFolder, 'agent-folders.json');
  let folders: Record<string, string[]> = {};
  try {
    folders = JSON.parse(readFileSync(file, 'utf8'));
  } catch {}
  const save = () => {
    mkdirSync(dataFolder, { recursive: true });
    // Whole or not at all, as agents.json: a cut file would lose every
    // folder the person allowed (RT-189).
    writeWholeSync(file, JSON.stringify(folders, null, 2), 0o600);
  };

  // Folders the person picked for an agent in the folder dialog: their
  // files are read without asking until the app quits, never written
  // (an import is not leave to save over the person's only copies).
  const granted = new Map<string, string[]>();

  /**
   * Whether `path` (already real) is inside one of the agent's folders: to
   * write, only those the person gave it in Settings › AI.
   */
  const allowed = async (
    agentId: string,
    real: string,
    { write = false }: { write?: boolean } = {},
  ) => {
    for (const folder of [
      ...(folders[agentId] ?? []),
      ...(write ? [] : (granted.get(agentId) ?? [])),
    ]) {
      const root = await realpath(folder).catch(() => null);
      if (root && inside(real, root)) return true;
    }
    return false;
  };

  const owner = () => {
    const shown = window();
    if (shown && !HIDDEN) {
      if (shown.isMinimized()) shown.restore();
      shown.show();
      shown.focus();
    }
    return shown;
  };

  const read = async (path: string): Promise<AgentFileData> => {
    const info = await stat(path);
    if (!info.isFile()) throw new Error(`${path} is not a file.`);
    const fit = fileFits(path, info.size, totalmem());
    if (!fit.fits) throw new Error(fit.why);
    allowPhoto(path);
    return {
      path,
      name: basename(path),
      type: TYPES[extname(path).toLowerCase()] ?? '',
      data: new Uint8Array(await readFile(path)),
      modified: info.mtimeMs,
    };
  };

  /** The files of a (real) folder `openFolder` hands out, in order. */
  const list = async (
    folder: string,
    options: { extensions: string[]; subfolders: boolean },
  ): Promise<AgentFolder> => {
    const found: { at: string; path: string }[] = [];
    const walk = async (dir: string, at: string) => {
      for (const entry of await readdir(dir, { withFileTypes: true })) {
        const inside = `${at}/${entry.name}`;
        // Links are left alone: nothing reaches outside the folder.
        if (entry.isDirectory()) {
          if (options.subfolders) await walk(join(dir, entry.name), inside);
        } else if (entry.isFile() && inPickedFolder(inside, options)) {
          found.push({ at: inside, path: join(dir, entry.name) });
        }
      }
    };
    await walk(folder, basename(folder));
    found.sort((a, b) => byPath(a.at, b.at));
    return { folder, paths: found.map(({ path }) => path) };
  };

  return {
    folders: (agentId: string) => folders[agentId] ?? [],
    /** The person picks a folder for the agent; null when they cancel. */
    async add(agentId: string): Promise<string | null> {
      const shown = owner();
      const options = {
        title: `A folder ${nameOf(agentId)} may use`,
        message: `${nameOf(agentId)} will read and write files in this folder without asking.`,
        properties: ['openDirectory', 'createDirectory'] as (
          | 'openDirectory'
          | 'createDirectory'
        )[],
      };
      const { canceled, filePaths } = shown
        ? await dialog.showOpenDialog(shown, options)
        : await dialog.showOpenDialog(options);
      const [folder] = filePaths;
      if (canceled || !folder) return null;
      const now = folders[agentId] ?? [];
      if (!now.includes(folder)) {
        folders = { ...folders, [agentId]: [...now, folder] };
        save();
      }
      return folder;
    },
    remove(agentId: string, folder: string) {
      folders = {
        ...folders,
        [agentId]: (folders[agentId] ?? []).filter((each) => each !== folder),
      };
      save();
    },
    /** A removed pairing takes its folders with it. */
    forget(agentId: string) {
      granted.delete(agentId);
      const { [agentId]: _, ...rest } = folders;
      folders = rest;
      save();
    },
    async openFolder(
      agentId: string,
      path: string,
      options: { extensions: string[]; subfolders: boolean },
    ): Promise<AgentFolder> {
      const asked = absolute(path);
      const real = await realpath(asked).catch(() => null);
      if (real && (await allowed(agentId, real))) {
        if (!(await stat(real)).isDirectory()) {
          throw new Error(`${asked} is not a folder.`);
        }
        return list(real, options);
      }
      const shown = owner();
      const name = nameOf(agentId);
      const dialogOptions = {
        title: `${name} wants to import a folder`,
        message: `${name} asked to import the photos in ${asked}. Choose the folder to give it, or cancel.`,
        defaultPath: asked,
        properties: ['openDirectory'] as 'openDirectory'[],
      };
      const { canceled, filePaths } = shown
        ? await dialog.showOpenDialog(shown, dialogOptions)
        : await dialog.showOpenDialog(dialogOptions);
      const [chosen] = filePaths;
      if (canceled || !chosen) throw new Error('The person did not allow it.');
      const folder = await realpath(chosen);
      granted.set(agentId, [...(granted.get(agentId) ?? []), folder]);
      return list(folder, options);
    },
    async open(agentId: string, path: string): Promise<AgentFileData> {
      const asked = absolute(path);
      const real = await realpath(asked).catch(() => null);
      if (real && (await allowed(agentId, real))) return read(real);
      const shown = owner();
      const name = nameOf(agentId);
      const options = {
        title: `${name} wants to open a file`,
        message: `${name} asked to open ${asked}. Choose the file to give it, or cancel.`,
        defaultPath: asked,
        properties: ['openFile'] as 'openFile'[],
      };
      const { canceled, filePaths } = shown
        ? await dialog.showOpenDialog(shown, options)
        : await dialog.showOpenDialog(options);
      const [chosen] = filePaths;
      if (canceled || !chosen) throw new Error('The person did not allow it.');
      return read(chosen);
    },
    /**
     * Starts writing a file for an agent, its parts sent after: at once in
     * its folders, else where the person saves it. The write and its path.
     */
    async save(
      agentId: string,
      path: string,
    ): Promise<{ whole: WholeWrite; path: string }> {
      const asked = absolute(path);
      const folder = await realpath(dirname(asked)).catch(() => null);
      const named = folder ? join(folder, basename(asked)) : null;
      // A file there may be a link elsewhere: where it writes is what counts.
      const real = named && (await realpath(named).catch(() => named));
      if (real && (await allowed(agentId, real, { write: true }))) {
        // Never through a link (one to nothing yet is left as it was named),
        // and written whole: a failed save leaves the person's file (RT-183).
        const whole = await startReplacing(real, { noLink: true }).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code === 'ELOOP') {
              throw new Error(
                `${asked} is a link: the app does not save through it.`,
              );
            }
            throw error;
          },
        );
        return { whole, path: real };
      }
      const shown = owner();
      const name = nameOf(agentId);
      const options = {
        title: `${name} wants to save a file`,
        message: `${name} asked to save to ${asked}. Choose where, or cancel.`,
        defaultPath: asked,
      };
      const { canceled, filePath } = shown
        ? await dialog.showSaveDialog(shown, options)
        : await dialog.showSaveDialog(options);
      if (canceled || !filePath)
        throw new Error('The person did not allow it.');
      return { whole: await startReplacing(filePath), path: filePath };
    },
  };
}
