// The desktop app's implementations of the platform interfaces, over the
// bridge its preload script exposes (`window.photoDesktop`). Settings stay in
// the window's localStorage, under the keys the boot scripts read before the
// first paint; files go to the app's data folder, saving through a save
// dialog, and outside agents through the app's localhost endpoint.

import type { FileStore, Platform, Settings } from '@photo/platform';

import type { DesktopBridge } from './bridge';

export type { DesktopBridge, DesktopFiles } from './bridge';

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

/** Every service, as the desktop app provides it. */
export function createDesktopPlatform(bridge: DesktopBridge): Platform {
  return {
    settings: createDesktopSettings(),
    files: createDesktopFileStore(bridge.files),
    saver: {
      save(data, fileName) {
        void data
          .arrayBuffer()
          .then((buffer) => bridge.saveFile(fileName, new Uint8Array(buffer)));
      },
      // The system share sheet is a phone's; the desktop saves.
      canShare: () => false,
      share: async () => {
        throw new Error('Sharing is not available here.');
      },
    },
    clipboard: { writeText: (text) => bridge.writeClipboard(text) },
    agents: bridge.agents,
  };
}
