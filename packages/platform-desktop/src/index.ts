// The desktop app's implementations of the platform interfaces, over the
// bridge its preload script exposes (`window.photoDesktop`). Settings stay in
// the window's localStorage, under the keys the boot scripts read before the
// first paint; files go to the app's data folder, saving through a save
// dialog, and outside agents through the app's localhost endpoint.

import {
  type DocumentPlace,
  type FileStore,
  type GeneratorModel,
  type ImageGenerator,
  openedFilesQueue,
  type Platform,
  type Settings,
} from '@photo/platform';

import type { DesktopBridge, DesktopGenerator } from './bridge';
import { createDesktopLocalFonts } from './local-fonts';

export type {
  DesktopBridge,
  DesktopFiles,
  DesktopGenerator,
  DesktopPhotos,
  DiskPhoto,
  OpenedFile,
} from './bridge';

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

/**
 * The generator in the app's main process: each call a task of its own,
 * its progress heard back and its stop sent over.
 */
export function createDesktopImageGenerator(
  generator: () => DesktopGenerator,
): ImageGenerator {
  let next = 0;
  const listeners = new Map<number, (done: number, total: number) => void>();
  // Heard once, for as long as the window is open.
  let listening = false;
  const task = async <T>(
    onProgress: ((done: number, total: number) => void) | undefined,
    signal: AbortSignal | undefined,
    run: (task: number) => Promise<T>,
  ): Promise<T> => {
    if (signal?.aborted) throw new Error('Stopped.');
    if (!listening) {
      listening = true;
      generator().onProgress((id, done, total) =>
        listeners.get(id)?.(done, total),
      );
    }
    const id = ++next;
    if (onProgress) listeners.set(id, onProgress);
    const stop = () => generator().cancel(id);
    signal?.addEventListener('abort', stop);
    try {
      return await run(id);
    } finally {
      listeners.delete(id);
      signal?.removeEventListener('abort', stop);
    }
  };
  return {
    isKept: (model) => generator().isKept(plain(model)),
    download: (model, onProgress, signal) =>
      task(onProgress, signal, (id) => generator().download(id, plain(model))),
    remove: (model) => generator().remove(plain(model)),
    generate: (request, onProgress, signal) =>
      task(onProgress, signal, (id) =>
        generator().generate(id, { ...request, model: plain(request.model) }),
      ),
  };
}

/** A model as it crosses to the app: its id and files, nothing else. */
const plain = (model: GeneratorModel): GeneratorModel => ({
  id: model.id,
  files: model.files.map(({ name, url, sha256, bytes, role }) => ({
    name,
    url,
    sha256,
    bytes,
    ...(role ? { role } : {}),
  })),
});

const bytes = async (data: Blob | string) =>
  typeof data === 'string' ? data : new Uint8Array(await data.arrayBuffer());

/** Files in the app's data folder. */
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
      save(data, fileName) {
        void data
          .arrayBuffer()
          .then((buffer) =>
            bridge().saveFile(fileName, new Uint8Array(buffer)),
          );
      },
      // The system share sheet is a phone's; the desktop saves.
      canShare: () => false,
      share: async () => {
        throw new Error('Sharing is not available here.');
      },
    },
    documents: {
      async saveAs(data, fileName) {
        const path = await bridge().saveDocument(
          fileName,
          new Uint8Array(await data.arrayBuffer()),
          null,
        );
        return path ? { name: nameOf(path), id: path } : null;
      },
      async save(place, data) {
        const path = await bridge().saveDocument(
          place.name,
          new Uint8Array(await data.arrayBuffer()),
          place.id,
        );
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
    fonts: createDesktopLocalFonts(),
    generator: createDesktopImageGenerator(() => bridge().generator),
    agents: {
      endpoint: () => bridge().agents.endpoint(),
      agents: () => bridge().agents.agents(),
      pair: (name, mode) => bridge().agents.pair(name, mode),
      setMode: (id, mode) => bridge().agents.setMode(id, mode),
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
      saveFile: (agentId, path, data) =>
        bridge().agents.saveFile(agentId, path, data),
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
