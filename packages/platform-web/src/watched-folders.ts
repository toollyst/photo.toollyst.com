import {
  endsInNothing,
  inPickedFolder,
  WATCHED_TAIL,
  type WatchedFile,
  type WatchedFolders,
} from '@photo/platform';

import type { PhotoHandle } from './photo-sources';

/** A folder's handle as this needs it (the File System Access API); the permission calls are not in every DOM typing yet. */
export type ReadHandle = {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<PhotoHandle | ReadHandle>;
  getDirectoryHandle(name: string): Promise<ReadHandle>;
  getFileHandle(name: string): Promise<PhotoHandle>;
  queryPermission?(descriptor: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'read' }): Promise<PermissionState>;
};

/** Where the handles are kept between visits. */
export type ReadHandleStore = {
  get(ref: string): Promise<ReadHandle | undefined>;
  set(ref: string, handle: ReadHandle): Promise<void>;
  delete(ref: string): Promise<void>;
};

type Picker = (options: { mode: 'read'; id: string }) => Promise<ReadHandle>;

const pagePicker = (): Picker | undefined =>
  typeof window === 'undefined'
    ? undefined
    : (window as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(
        window,
      );

type Observer = {
  observe(handle: ReadHandle, options: { recursive: boolean }): Promise<void>;
  disconnect(): void;
};
type Observing = new (heard: () => void) => Observer;

/** How often a folder is looked in where the browser doesn't say what changes. */
const LOOK_MS = 1500;
/** How many files are asked about at once. */
const AT_ONCE = 64;

/**
 * Folders to watch in a browser that lets a page read one again (Chromium);
 * undefined in any other. After a visit the person allows it once more,
 * unless they let the site always read it.
 */
export function createWebWatchedFolders({
  picker = pagePicker,
  store,
  hold,
  observer = (globalThis as { FileSystemObserver?: Observing })
    .FileSystemObserver,
}: {
  picker?: () => Picker | undefined;
  store: ReadHandleStore;
  /** Ties a file to the handle it came from, to be remembered by. */
  hold: (file: File, handle: PhotoHandle) => void;
  observer?: Observing;
}): WatchedFolders | undefined {
  if (!picker()) return undefined;
  const handles = new Map<string, ReadHandle>();
  const handleOf = async (id: string) => {
    const handle = handles.get(id) ?? (await store.get(id).catch(() => null));
    if (handle) handles.set(id, handle);
    return handle ?? null;
  };
  const isAllowed = async (handle: ReadHandle) =>
    !handle.queryPermission ||
    (await handle.queryPermission({ mode: 'read' })) === 'granted';
  const isThere = async (handle: ReadHandle) => {
    try {
      for await (const _ of handle.values()) break;
      return true;
    } catch {
      return false;
    }
  };
  return {
    async pick() {
      let handle: ReadHandle;
      try {
        const show = picker();
        if (!show) return null;
        handle = await show({ mode: 'read', id: 'watch' });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return null;
        }
        throw error;
      }
      const id = `watched-folder:${crypto.randomUUID()}`;
      handles.set(id, handle);
      await store.set(id, handle).catch(() => {});
      return { id, name: handle.name };
    },
    async state(id) {
      const handle = await handleOf(id);
      if (!handle) return 'missing';
      if (!(await isAllowed(handle))) return 'needs-permission';
      return (await isThere(handle)) ? 'here' : 'missing';
    },
    async allow(id) {
      const handle = await handleOf(id);
      if (!handle) return false;
      const state = await handle.requestPermission?.({ mode: 'read' });
      return (!state || state === 'granted') && isThere(handle);
    },
    async files(id, options) {
      const handle = await handleOf(id);
      if (!handle || !(await isAllowed(handle))) return null;
      const found: { path: string; file: PhotoHandle }[] = [];
      const list = async (folder: ReadHandle, inside: string) => {
        for await (const entry of folder.values()) {
          const path = inside + entry.name;
          if (entry.kind === 'directory') {
            if (options.subfolders && !entry.name.startsWith('.')) {
              await list(entry as ReadHandle, `${path}/`).catch(() => {});
            }
          } else if (inPickedFolder(`folder/${path}`, options)) {
            found.push({ path, file: entry as PhotoHandle });
          }
        }
      };
      try {
        await list(handle, '');
      } catch {
        return null;
      }
      const files: WatchedFile[] = [];
      for (let at = 0; at < found.length; at += AT_ONCE) {
        const infos = await Promise.all(
          found.slice(at, at + AT_ONCE).map(async ({ path, file }) => {
            const info = await file.getFile().catch(() => null);
            return (
              info && { path, size: info.size, modified: info.lastModified }
            );
          }),
        );
        for (const info of infos) if (info) files.push(info);
      }
      return files;
    },
    async open(id, path) {
      const parts = path.split('/');
      let at = await handleOf(id);
      if (!at || parts.some((part) => !part || part === '..')) return null;
      try {
        for (const part of parts.slice(0, -1)) {
          at = await at.getDirectoryHandle(part);
        }
        const handle = await at.getFileHandle(parts[parts.length - 1]);
        const file = await handle.getFile();
        if (!file.size) return null;
        const tail = await file.slice(-WATCHED_TAIL).arrayBuffer();
        if (endsInNothing(new Uint8Array(tail))) return null;
        hold(file, handle);
        return file;
      } catch {
        return null;
      }
    },
    watch(id, changed) {
      let isOver = false;
      let timer: ReturnType<typeof setInterval> | undefined;
      let observing: Observer | null = null;
      const begin = async () => {
        const handle = await handleOf(id);
        if (isOver || !handle) return;
        if (observer) {
          try {
            observing = new observer(() => !isOver && changed());
            await observing.observe(handle, { recursive: true });
            if (isOver) observing.disconnect();
            return;
          } catch {
            // Not this folder: looked in now and then instead.
            observing?.disconnect();
            observing = null;
          }
        }
        if (!isOver) timer = setInterval(changed, LOOK_MS);
      };
      void begin();
      return () => {
        isOver = true;
        clearInterval(timer);
        observing?.disconnect();
      };
    },
    async forget(id) {
      handles.delete(id);
      await store.delete(id).catch(() => {});
    },
  };
}
