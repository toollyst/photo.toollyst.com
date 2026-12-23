// The desktop app's implementations of the platform interfaces, over the
// bridge its preload script exposes (`window.photoDesktop`). Settings stay in
// the window's localStorage, under the keys the boot scripts read before the
// first paint; files go to the app's data folder, saving through a save
// dialog, and outside agents through the app's localhost endpoint.

import {
  type DocumentPlace,
  FileNotSaved,
  type FileStore,
  type NotSavedWhy,
  openedFilesQueue,
  type Platform,
  type Settings,
} from '@photo/platform';

import type { DesktopBridge, DesktopPartWrites } from './bridge';
import { createDesktopLocalFonts } from './local-fonts';
import { createDesktopMachine } from './machine';

export type {
  DesktopBridge,
  DesktopFiles,
  DesktopMachine,
  DesktopPartWrites,
  DesktopPhotos,
  DiskPhoto,
  OpenedFile,
} from './bridge';
export { createDesktopMachine };

/**
 * Settings in the window's localStorage, as on the web: the boot scripts read
 * the same keys before the first paint. The app keeps the window's storage.
 */
function createDesktopSettings(): Settings {
  return {
    get: (key) => localStorage.getItem(key),
    set: (key, value) => localStorage.setItem(key, value),
    remove: (key) => localStorage.removeItem(key),
  };
}

const bytes = async (data: Blob | string) =>
  typeof data === 'string' ? data : new Uint8Array(await data.arrayBuffer());

/** Files in the app's data folder. */
/** Bytes a part of a file carries from the window to the app. */
const PART = 64 * 1024 * 1024;

/**
 * Sends `data` to the write `id` the app started, a part at a time (never
 * the whole in one buffer), then puts it in place; stops it on a failure.
 */
async function sendParts(parts: DesktopPartWrites, id: number, data: Blob) {
  try {
    for (let at = 0; at < data.size; at += PART) {
      const part = await data.slice(at, at + PART).arrayBuffer();
      await parts.write(id, new Uint8Array(part));
    }
    await parts.finish(id);
  } catch (error) {
    await parts.abort(id).catch(() => undefined);
    throw error;
  }
}

/**
 * Why a save failed. The app's errors come over as text, with the system's
 * code in it. A part of the file the window can't read back is one the
 * browser had no room on the disk to keep.
 */
function notSavedWhy(error: unknown): NotSavedWhy {
  const { name, message } = error as Error;
  if (name === 'NotReadableError' || /\b(ENOSPC|EDQUOT)\b/.test(message)) {
    return 'no-room';
  }
  return /\b(EACCES|EPERM|EROFS)\b/.test(message) ? 'not-allowed' : 'unwritten';
}

export function createDesktopFileStore(
  files: DesktopBridge['files'],
): FileStore {
  return {
    available: async () => true,
    // Nothing clears an app's data folder under pressure.
    persist: async () => true,
    async read(path) {
      const data = await files.read(path);
      if (!data) return null;
      const name = path.split('/').filter(Boolean).at(-1) ?? '';
      return new File([data as Uint8Array<ArrayBuffer>], name);
    },
    write: async (path, data) => files.write(path, await bytes(data)),
    remove: (path) => files.remove(path),
    folders: (path) => files.folders(path),
    usage: () => files.usage(),
  };
}

/**
 * Every service, as the desktop app provides it. `bridge` is asked on each
 * call, so the platform can be registered before the window has one (the
 * page is also rendered ahead of time, with no window at all).
 */
export function createDesktopPlatform(bridge: () => DesktopBridge): Platform {
  /** A document written where the app says, in parts; its path, or null. */
  const saveDocument = async (
    fileName: string,
    data: Blob,
    path: string | null,
  ) => {
    const started = await bridge().saveDocument(fileName, path);
    if (!started) return null;
    await sendParts(bridge().parts, started.id, data);
    return started.path;
  };
  const files: DesktopBridge['files'] = {
    read: (path) => bridge().files.read(path),
    write: (path, data) => bridge().files.write(path, data),
    remove: (path) => bridge().files.remove(path),
    folders: (path) => bridge().files.folders(path),
    usage: () => bridge().files.usage(),
  };
  const opened = openedFilesQueue();
  let listening = false;
  // Documents the app opened, by the File the window got: saved back there.
  const places = new WeakMap<File, DocumentPlace>();
  // Where each file the app opened is on disk, to open its photo again.
  const paths = new WeakMap<File, string>();
  const nameOf = (path: string) => path.split(/[\\/]/).at(-1) ?? path;
  return {
    settings: createDesktopSettings(),
    files: createDesktopFileStore(files),
    opened: {
      listen(listener) {
        if (!listening) {
          listening = true;
          bridge().onOpenFiles((list) =>
            opened.deliver(
              list.map(({ name, type, data, path, document }) => {
                const file = new File([data as Uint8Array<ArrayBuffer>], name, {
                  type,
                });
                if (path) paths.set(file, path);
                if (path && document) {
                  places.set(file, { name: nameOf(path), id: path });
                }
                return file;
              }),
            ),
          );
        }
        return opened.opened.listen(listener);
      },
    },
    photos: {
      // The page's file input picks: its files have paths.
      pick: async () => null,
      // The page's folder input picks: its files have paths too.
      pickFolder: async () => null,
      dropped: async (transfer) => [...transfer.files],
      remember: (file) =>
        bridge().photos.remember(file, paths.get(file) ?? null),
      async open(ref) {
        const photo = await bridge().photos.open(ref);
        if (!photo) return 'missing';
        return new File([photo.data as Uint8Array<ArrayBuffer>], photo.name, {
          lastModified: photo.modified,
        });
      },
      // An app reads what the person let it, without asking again.
      request: async () => true,
      forget: (ref) => bridge().photos.forget(ref),
    },
    saver: {
      async save(data, fileName) {
        try {
          const id = await bridge().saveFile(fileName);
          if (id === null) return false;
          await sendParts(bridge().parts, id, data);
          return true;
        } catch (error) {
          throw new FileNotSaved(notSavedWhy(error), error);
        }
      },
      // The system share sheet is a phone's; the desktop saves.
      canShare: () => false,
      share: async () => {
        throw new Error('Sharing is not available here.');
      },
    },
    documents: {
      async saveAs(data, fileName) {
        const path = await saveDocument(fileName, data, null);
        return path ? { name: nameOf(path), id: path } : null;
      },
      async save(place, data) {
        const path = await saveDocument(place.name, data, place.id);
        if (!path) throw new Error('The project was not saved.');
      },
      placeOf: (file) => places.get(file) ?? null,
    },
    clipboard: {
      writeText: (text) => bridge().writeClipboard(text),
      writeImage: async (png) =>
        bridge().writeClipboardImage(new Uint8Array(await png.arrayBuffer())),
    },
    menu: {
      listen: (listener) => bridge().onMenuCommand(listener),
      showKeys: (keys) => bridge().setMenuKeys(keys),
    },
    windowCapture: {
      capture: (longestSide) => bridge().captureWindow(longestSide),
    },
    closing: {
      answer: (asker) => bridge().onClosing(asker),
    },
    machine: createDesktopMachine(() => bridge().machine),
    fonts: createDesktopLocalFonts(),
    agents: {
      endpoint: () => bridge().agents.endpoint(),
      agents: () => bridge().agents.agents(),
      pair: (name, mode) => bridge().agents.pair(name, mode),
      setMode: (id, mode) => bridge().agents.setMode(id, mode),
      setShareLocation: (id, share) =>
        bridge().agents.setShareLocation(id, share),
      unpair: (id) => bridge().agents.unpair(id),
      addFolder: (id) => bridge().agents.addFolder(id),
      removeFolder: (id, folder) => bridge().agents.removeFolder(id, folder),
      async openFile(agentId, path) {
        const read = await bridge().agents.openFile(agentId, path);
        const file = new File(
          [read.data as Uint8Array<ArrayBuffer>],
          read.name,
          { type: read.type, lastModified: read.modified },
        );
        // A work it opens refers to it there.
        paths.set(file, read.path);
        return { path: read.path, file };
      },
      openFolder: (agentId, path, options) =>
        bridge().agents.openFolder(agentId, path, options),
      async saveFile(agentId, path, data) {
        const started = await bridge().agents.saveFile(agentId, path);
        await sendParts(bridge().parts, started.id, data);
        return started.path;
      },
      installClaudeExtension: (token) =>
        bridge().agents.installClaudeExtension(token),
      findClaudeDesktop: () => bridge().agents.findClaudeDesktop(),
      openClaudeDesktop: () => bridge().agents.openClaudeDesktop(),
      onChange: (listener) => bridge().agents.onChange(listener),
      serve: (sessions) => bridge().agents.serve(sessions),
      onShowConnections: (listener) =>
        bridge().agents.onShowConnections(listener),
    },
  };
}

/** The bridge the app's preload script put on the window. */
export function windowBridge(): DesktopBridge {
  const bridge =
    typeof window === 'undefined' ? undefined : window.photoDesktop;
  if (!bridge) throw new Error('This page runs only inside the desktop app.');
  return bridge;
}
