// The desktop app's implementations of the platform interfaces, over the
// bridge its preload script exposes (`window.photoDesktop`). Settings stay in
// the window's localStorage, under the keys the boot scripts read before the
// first paint; files go to the app's data folder, saving through a save
// dialog, and outside agents through the app's localhost endpoint.

import {
  type DocumentPlace,
  droppedEntries,
  type FileStore,
  NotSaved,
  OPENABLE_TYPES,
  openedFilesQueue,
  type Platform,
  type Settings,
} from '@photo/platform';

import {
  type DesktopBridge,
  type DesktopPartWrites,
  type DiskFile,
  PART,
} from './bridge';
import { createDesktopLocalFonts } from './local-fonts';
import { createDesktopMachine } from './machine';

export type {
  DesktopBridge,
  OpenedFile,
} from './bridge';
export { PART } from './bridge';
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

const notSaved = (error: unknown): never => {
  throw new NotSaved(error);
};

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
    throw new NotSaved(error);
  }
}

/**
 * A file on disk, read a part at a time (never held in one buffer of the
 * window); again from the start when it changed on the way, a few times at
 * most. Null when it is gone.
 */
async function wholeFile(
  open: () => Promise<DiskFile | null>,
  read: (at: number, modified: number) => Promise<Uint8Array | null>,
): Promise<File | null> {
  for (let tries = 0; tries < 5; tries++) {
    const file = await open();
    if (!file) return null;
    const { name, size, modified } = file;
    const parts: Blob[] = [];
    let part: Uint8Array | null = file.data;
    let at = 0;
    while (part) {
      parts.push(new Blob([part as Uint8Array<ArrayBuffer>]));
      at += part.length;
      if (at >= size) {
        // Whole, as a browser's File says it.
        return new File(parts, name, { lastModified: Math.trunc(modified) });
      }
      part = await read(at, modified);
    }
  }
  return null;
}

/**
 * Files in the app's data folder: a large one (a LUT's table, a baked
 * layer, a model) in parts, so writing or reading it holds the window no
 * longer than a part takes to cross. Writes of one file land in the order they were asked,
 * whatever their sizes.
 */
export function createDesktopFileStore(
  files: DesktopBridge['files'],
  parts: DesktopPartWrites,
): FileStore {
  const writing = new Map<string, Promise<void>>();
  const inOrder = (path: string, write: () => Promise<void>) => {
    const before = writing.get(path);
    const next = before ? before.then(write, write) : write();
    writing.set(path, next);
    const over = () => {
      if (writing.get(path) === next) writing.delete(path);
    };
    next.then(over, over);
    return next;
  };
  return {
    available: async () => true,
    // Nothing clears an app's data folder under pressure.
    persist: async () => true,
    read: (path) =>
      wholeFile(
        () => files.open(path),
        (at, modified) => files.read(path, at, modified),
      ),
    size: (path) => files.size(path),
    write: (path, data) =>
      inOrder(path, async () =>
        typeof data !== 'string' && data.size > PART
          ? sendParts(parts, await files.startWrite(path), data)
          : files.write(path, await bytes(data)),
      ),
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
    data: (path: string) => Promise<Blob>,
    path: string | null,
  ) => {
    const started = await bridge().saveDocument(fileName, path);
    if (!started) return null;
    const made = await data(started.path).catch(async (error) => {
      // What is there stays as it was.
      await parts.abort(started.id).catch(() => undefined);
      throw error;
    });
    await sendParts(parts, started.id, made);
    return started.path;
  };
  const files: DesktopBridge['files'] = {
    open: (path) => bridge().files.open(path),
    read: (path, at, modified) => bridge().files.read(path, at, modified),
    size: (path) => bridge().files.size(path),
    write: (path, data) => bridge().files.write(path, data),
    startWrite: (path) => bridge().files.startWrite(path),
    remove: (path) => bridge().files.remove(path),
    folders: (path) => bridge().files.folders(path),
    usage: () => bridge().files.usage(),
  };
  const parts: DesktopPartWrites = {
    write: (id, part) => bridge().parts.write(id, part),
    finish: (id) => bridge().parts.finish(id),
    abort: (id) => bridge().parts.abort(id),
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
    files: createDesktopFileStore(files, parts),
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
      // Its files have paths, those in its folders too.
      dropped: (transfer) => droppedEntries(transfer).files(),
      remember: (file) =>
        bridge().photos.remember(file, paths.get(file) ?? null),
      async open(ref) {
        const file = await wholeFile(
          () => bridge().photos.open(ref),
          (at, modified) => bridge().photos.read(ref, at, modified),
        );
        return file ?? 'missing';
      },
      has: (ref) => bridge().photos.has(ref),
      stamp: (ref) => bridge().photos.stamp(ref),
      moved: (from, to) => bridge().photos.moved(from, to),
      // An app reads what the person let it, without asking again.
      request: async () => true,
      forget: (ref) => bridge().photos.forget(ref),
    },
    sidecars: {
      read: (ref, name) => bridge().photos.readBeside(ref, name),
      write: (ref, name, text) => bridge().photos.writeBeside(ref, name, text),
    },
    saver: {
      async save(data, fileName) {
        const id = await bridge().saveFile(fileName).catch(notSaved);
        if (id === null) return false;
        await sendParts(parts, id, data);
        return true;
      },
      // The system share sheet is a phone's; the desktop saves.
      canShare: () => false,
      share: async () => {
        throw new Error('Sharing is not available here.');
      },
    },
    documents: {
      async saveAs(data, fileName) {
        const placeAt = (path: string) => ({ name: nameOf(path), id: path });
        const path = await saveDocument(
          fileName,
          (path) =>
            typeof data === 'function'
              ? data(placeAt(path))
              : Promise.resolve(data),
          null,
        );
        return path ? placeAt(path) : null;
      },
      async save(place, data) {
        const path = await saveDocument(place.name, async () => data, place.id);
        if (!path) throw new Error('The project was not saved.');
      },
      placeOf: (file) => places.get(file) ?? null,
      // Both are the file's path.
      isAt: (place, ref) => place.id === ref,
    },
    folders: {
      async pick() {
        const path = await bridge().folders.pick();
        return path === null ? null : { id: path, name: nameOf(path) };
      },
      again: async (id) =>
        (await bridge().folders.has(id)) ? { id, name: nameOf(id) } : null,
      names: ({ id }, inside) => bridge().folders.names(id, inside ?? null),
      stamp: ({ id }, path) => bridge().folders.stamp(id, path),
      async write({ id }, path, data) {
        const started = await bridge()
          .folders.startWrite(id, path)
          .catch(notSaved);
        await sendParts(parts, started, data);
      },
      show: ({ id }, path) => bridge().folders.show(id, path ?? null),
    },
    watched: {
      async pick() {
        const path = await bridge().watched.pick();
        return path === null ? null : { id: path, name: nameOf(path) };
      },
      state: async (id) =>
        (await bridge().watched.has(id)) ? 'here' : 'missing',
      // An app reads what the person let it, without asking again.
      allow: (id) => bridge().watched.has(id),
      files: (id, options) => bridge().watched.files(id, options),
      async open(id, path) {
        const full = await bridge().watched.ready(id, path);
        if (!full) return null;
        const read = await wholeFile(
          () => bridge().photos.open(full),
          (at, modified) => bridge().photos.read(full, at, modified),
        );
        if (!read) return null;
        const ending = /\.[^.]+$/.exec(read.name)?.[0].toLowerCase() ?? '';
        // Its type as the system would say it: a picker's file has one.
        const file = new File([read], read.name, {
          type: OPENABLE_TYPES[ending] ?? '',
          lastModified: read.lastModified,
        });
        // A work it comes into refers to it there.
        paths.set(file, full);
        return file;
      },
      watch: (id, changed) => bridge().watched.watch(id, changed),
      forget: (id) => bridge().watched.forget(id),
    },
    printer: {
      async print(paper) {
        const printed = await bridge().print(paper);
        if (typeof printed === 'string') throw new Error(printed);
        return printed;
      },
    },
    clipboard: {
      writeText: (text) => bridge().writeClipboard(text),
      writeImage: async (png) =>
        bridge().writeClipboardImage(new Uint8Array(await png.arrayBuffer())),
    },
    menu: {
      listen: (listener) => bridge().onMenuCommand(listener),
      showKeys: (keys) => bridge().setMenuKeys(keys),
      showItems: (sections) => bridge().setMenuItems(sections),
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
        await sendParts(parts, started.id, data);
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
