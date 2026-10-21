// Files an agent asks for, with the app in between (docs/agent-parity.md §4):
// agents never touch paths themselves. Inside the folders the person gave an
// agent, the app reads and writes at once; anywhere else the person decides
// in the system's open or save dialog. Paths are resolved (~, symlinks)
// before they are checked, so nothing reaches outside a folder.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, extname, isAbsolute, join, sep } from 'node:path';

import type { AgentFile } from '@photo/platform';
import { type BrowserWindow, dialog } from 'electron';

import { HIDDEN } from './hidden';

/** Larger than any photo the editor takes; never read into memory. */
const MAX_READ = 512 * 1024 * 1024;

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
function absolute(path: string): string {
  const expanded =
    path === '~' || path.startsWith('~/')
      ? join(homedir(), path.slice(1))
      : path;
  if (!isAbsolute(expanded)) {
    throw new Error(`Give a full path (from / or ~): ${path}`);
  }
  return expanded;
}

const inside = (child: string, parent: string) =>
  child === parent ||
  child.startsWith(parent.endsWith(sep) ? parent : parent + sep);

export function createAgentFiles({
  dataFolder,
  nameOf,
  window,
}: {
  dataFolder: string;
  /** The agent's name, for the dialogs. */
  nameOf: (agentId: string) => string;
  /** The window to put the dialogs on, brought to the front. */
  window: () => BrowserWindow | null;
}) {
  const file = join(dataFolder, 'agent-folders.json');
  let folders: Record<string, string[]> = {};
  try {
    folders = JSON.parse(readFileSync(file, 'utf8'));
  } catch {}
  const save = () => {
    mkdirSync(dataFolder, { recursive: true });
    writeFileSync(file, JSON.stringify(folders, null, 2), { mode: 0o600 });
  };

  /** Whether `path` (already real) is inside one of the agent's folders. */
  const allowed = async (agentId: string, real: string) => {
    for (const folder of folders[agentId] ?? []) {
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

  const read = async (path: string): Promise<AgentFile> => {
    const info = await stat(path);
    if (!info.isFile()) throw new Error(`${path} is not a file.`);
    if (info.size > MAX_READ) throw new Error(`${path} is too large to open.`);
    return {
      path,
      name: basename(path),
      type: TYPES[extname(path).toLowerCase()] ?? '',
      data: new Uint8Array(await readFile(path)),
    };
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
      const { [agentId]: _, ...rest } = folders;
      folders = rest;
      save();
    },
    async open(agentId: string, path: string): Promise<AgentFile> {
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
    async save(agentId: string, path: string, data: Uint8Array) {
      const asked = absolute(path);
      const folder = await realpath(dirname(asked)).catch(() => null);
      const real = folder ? join(folder, basename(asked)) : null;
      if (real && (await allowed(agentId, real))) {
        await writeFile(real, data);
        return real;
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
      await writeFile(filePath, data);
      return filePath;
    },
  };
}
