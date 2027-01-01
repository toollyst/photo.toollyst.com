import {
  NotSaved,
  type SaveFolder,
  type SaveFolders,
  savePath,
} from '@photo/platform';

import { createIndexedDbHandleStore } from './photo-sources';

type Writing = {
  write(data: Blob): Promise<void>;
  /** In place of the file there was, only now. */
  close(): Promise<void>;
  abort(): Promise<void>;
};

/** A folder's handle as this needs it (the File System Access API); the permission calls are not in every DOM typing yet. */
export type WriteHandle = {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<{ kind: 'file' | 'directory'; name: string }>;
  getDirectoryHandle(
    name: string,
    options?: { create: boolean },
  ): Promise<WriteHandle>;
  getFileHandle(
    name: string,
    options?: { create: boolean },
  ): Promise<{
    createWritable(): Promise<Writing>;
    getFile(): Promise<Pick<File, 'size' | 'lastModified'>>;
  }>;
  removeEntry(name: string): Promise<void>;
  requestPermission?(descriptor: {
    mode: 'readwrite';
  }): Promise<PermissionState>;
};

/** Where the handles are kept between visits. */
export type WriteHandleStore = {
  get(ref: string): Promise<WriteHandle | undefined>;
  set(ref: string, handle: WriteHandle): Promise<void>;
};

type Picker = (options: {
  mode: 'readwrite';
  id: string;
}) => Promise<WriteHandle>;

const pagePicker = (): Picker | undefined =>
  typeof window === 'undefined'
    ? undefined
    : (window as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(
        window,
      );

const isNone = (error: unknown) =>
  error instanceof DOMException && error.name === 'NotFoundError';

/**
 * Folders picked in a browser that lets a page write in them (Chromium);
 * undefined in any other, which downloads.
 */
export function createWebSaveFolders({
  picker = pagePicker(),
  // A folder's handle beside the photos', under a name none of them has.
  store = createIndexedDbHandleStore() as unknown as WriteHandleStore,
}: {
  picker?: Picker;
  store?: WriteHandleStore;
} = {}): SaveFolders | undefined {
  if (!picker) return undefined;
  const handles = new Map<string, WriteHandle>();
  const handleOf = async ({ id }: SaveFolder) => {
    const handle = handles.get(id) ?? (await store.get(id));
    if (!handle) throw new Error('This folder was not picked.');
    handles.set(id, handle);
    return handle;
  };
  return {
    async pick() {
      let handle: WriteHandle;
      try {
        handle = await picker({ mode: 'readwrite', id: 'export' });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return null;
        }
        throw error;
      }
      const id = `save-folder:${crypto.randomUUID()}`;
      handles.set(id, handle);
      // One it can't keep is picked again another time.
      await store.set(id, handle).catch(() => {});
      return { id, name: handle.name };
    },
    async again(id) {
      const handle = await store.get(id).catch(() => undefined);
      if (!handle) return null;
      const state = await handle.requestPermission?.({ mode: 'readwrite' });
      if (state && state !== 'granted') return null;
      handles.set(id, handle);
      try {
        // Gone since: it says so when it is read.
        for await (const _ of handle.values()) break;
      } catch {
        return null;
      }
      return { id, name: handle.name };
    },
    async names(folder, inside) {
      const names: string[] = [];
      try {
        let at = await handleOf(folder);
        for (const part of inside ? savePath(inside) : []) {
          at = await at.getDirectoryHandle(part);
        }
        for await (const { kind, name } of at.values()) {
          if (kind === 'file') names.push(name);
        }
      } catch (error) {
        if (!isNone(error)) throw error;
      }
      return names;
    },
    async stamp(folder, path) {
      const parts = savePath(path);
      try {
        let at = await handleOf(folder);
        for (const part of parts.slice(0, -1)) {
          at = await at.getDirectoryHandle(part);
        }
        const handle = await at.getFileHandle(parts[parts.length - 1]);
        const { size, lastModified } = await handle.getFile();
        return { size, modified: lastModified };
      } catch (error) {
        if (!isNone(error)) throw error;
        return null;
      }
    },
    async write(folder, path, data) {
      const parts = savePath(path);
      const name = parts[parts.length - 1];
      let at = await handleOf(folder);
      for (const part of parts.slice(0, -1)) {
        at = await at.getDirectoryHandle(part, { create: true });
      }
      const isNew = await at.getFileHandle(name).then(
        () => false,
        () => true,
      );
      const file = await at.getFileHandle(name, { create: true });
      let writing: Writing | undefined;
      try {
        // Beside the file until it is closed: then it takes its place.
        writing = await file.createWritable();
        await writing.write(data);
        await writing.close();
      } catch (error) {
        await writing?.abort().catch(() => {});
        // Its name was made before a byte of it.
        if (isNew) await at.removeEntry(name).catch(() => {});
        throw new NotSaved(error);
      }
    },
  };
}
