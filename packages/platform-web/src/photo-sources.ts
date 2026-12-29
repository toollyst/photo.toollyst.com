import type { PhotoRef, PhotoSources } from '@photo/platform';
import {
  byPath,
  droppedEntries,
  inPickedFolder,
  withFolderPath,
} from '@photo/platform';

/**
 * A file handle as this needs it (the File System Access API): Chromium
 * browsers have them; the permission calls are not in every DOM typing yet.
 */
export type PhotoHandle = Pick<FileSystemFileHandle, 'kind' | 'name'> & {
  getFile(): Promise<File>;
  queryPermission?(descriptor: { mode: 'read' }): Promise<PermissionState>;
  requestPermission?(descriptor: { mode: 'read' }): Promise<PermissionState>;
};

/** Where the handles are kept between visits: IndexedDB in the browser. */
export type HandleStore = {
  get(ref: PhotoRef): Promise<PhotoHandle | undefined>;
  set(ref: PhotoRef, handle: PhotoHandle): Promise<void>;
  delete(ref: PhotoRef): Promise<void>;
};

const DATABASE = 'toollyst-photo-sources';
const STORE = 'handles';

/** Handles in IndexedDB, which keeps them (structured clone) across visits. */
export function createIndexedDbHandleStore(): HandleStore {
  let database: Promise<IDBDatabase> | null = null;
  const open = () => {
    database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  };
  const run = async <T>(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> => {
    const store = (await open()).transaction(STORE, mode).objectStore(STORE);
    return new Promise((resolve, reject) => {
      const request = action(store);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  return {
    get: (ref) => run('readonly', (store) => store.get(ref)),
    set: async (ref, handle) => {
      await run('readwrite', (store) => store.put(handle, ref));
    },
    delete: async (ref) => {
      await run('readwrite', (store) => store.delete(ref));
    },
  };
}

type Picker = (options: {
  multiple: boolean;
  types: { description: string; accept: Record<string, string[]> }[];
}) => Promise<PhotoHandle[]>;

/** The page's File System Access picker, where the browser has one. */
const pagePicker = (): Picker | null => {
  if (typeof window === 'undefined') return null;
  const picker = (window as { showOpenFilePicker?: Picker }).showOpenFilePicker;
  return picker ? picker.bind(window) : null;
};

/** A folder's handle as this needs it: its name and what is in it. */
export type FolderHandle = {
  kind: 'directory';
  name: string;
  values(): AsyncIterable<PhotoHandle | FolderHandle>;
};

type FolderPicker = (options: { mode: 'read' }) => Promise<FolderHandle>;

/** The page's File System Access folder picker, where the browser has one. */
const pageFolderPicker = (): FolderPicker | null => {
  if (typeof window === 'undefined') return null;
  const picker = (window as { showDirectoryPicker?: FolderPicker })
    .showDirectoryPicker;
  return picker ? picker.bind(window) : null;
};

/** The files of a folder that `pickFolder` hands out, or all of them, with their paths. */
async function filesIn(
  folder: FolderHandle,
  options: { extensions: string[]; subfolders: boolean } | null,
  path = folder.name,
): Promise<{ path: string; handle: PhotoHandle }[]> {
  const found: { path: string; handle: PhotoHandle }[] = [];
  for await (const entry of folder.values()) {
    const at = `${path}/${entry.name}`;
    if (entry.kind === 'directory') {
      if (!options || options.subfolders)
        found.push(...(await filesIn(entry, options, at)));
    } else if (!options || inPickedFolder(at, options)) {
      found.push({ path: at, handle: entry as PhotoHandle });
    }
  }
  return found;
}

type DropItem = DataTransferItem & {
  getAsFileSystemHandle?(): Promise<PhotoHandle | FolderHandle | null>;
};

const isFileHandle = (
  handle: PhotoHandle | FolderHandle | null | undefined,
): handle is PhotoHandle => handle?.kind === 'file';

/**
 * Photos in a browser: where it has file handles (Chromium), a photo picked
 * with its picker, dropped or opened with the installed app is found again
 * by its handle, kept in IndexedDB; reading it after a visit asks the
 * person once more, unless they let the site always read it. Elsewhere
 * (Safari, Firefox, pasted pictures) nothing is remembered. No copy of a
 * photo is kept either way.
 */
export function createWebPhotoSources({
  store = createIndexedDbHandleStore(),
  picker = pagePicker,
  folderPicker = pageFolderPicker,
}: {
  store?: HandleStore;
  picker?: () => Picker | null;
  folderPicker?: () => FolderPicker | null;
} = {}): PhotoSources & {
  /** Ties a file to the handle it came from (the installed app's launch queue). */
  hold(file: File, handle: PhotoHandle): void;
} {
  const held = new WeakMap<File, PhotoHandle>();
  const hold = (file: File, handle: PhotoHandle) => held.set(file, handle);
  const fromHandle = async (handle: PhotoHandle) => {
    const file = await handle.getFile();
    hold(file, handle);
    return file;
  };
  const allowed = async (handle: PhotoHandle) =>
    !handle.queryPermission ||
    (await handle.queryPermission({ mode: 'read' })) === 'granted';
  return {
    hold,
    async pick({ extensions, multiple }) {
      const show = picker();
      if (!show) return null;
      try {
        const handles = await show({
          multiple,
          types: [{ description: 'Photos', accept: { 'image/*': extensions } }],
        });
        return await Promise.all(handles.map(fromHandle));
      } catch (error) {
        // The person closed the picker.
        if ((error as Error).name === 'AbortError') return [];
        throw error;
      }
    },
    async pickFolder(options) {
      const show = folderPicker();
      if (!show) return null;
      let folder: FolderHandle;
      try {
        folder = await show({ mode: 'read' });
      } catch (error) {
        // The person closed the picker.
        if ((error as Error).name === 'AbortError') return [];
        throw error;
      }
      const found = await filesIn(folder, options);
      found.sort((a, b) => byPath(a.path, b.path));
      return Promise.all(
        found.map(async ({ handle, path }) =>
          withFolderPath(await fromHandle(handle), path),
        ),
      );
    },
    dropped(transfer) {
      // Asked for now, while the drop lasts; read once it has.
      const entries = droppedEntries(transfer);
      const handles = [...transfer.items]
        .filter((item) => item.kind === 'file')
        .map((item) =>
          Promise.resolve((item as DropItem).getAsFileSystemHandle?.()).catch(
            () => null,
          ),
        );
      return Promise.all([entries.files(), ...handles]).then(
        async ([files, ...found]) => {
          const loose = files.filter((file) => !file.webkitRelativePath);
          const inFolders = new Map<string, PhotoHandle>();
          for (const handle of found) {
            if (isFileHandle(handle)) {
              const file = loose.find((each) => each.name === handle.name);
              if (file) hold(file, handle);
            } else if (handle?.kind === 'directory') {
              const inside = await filesIn(handle, null).catch(() => []);
              for (const each of inside) inFolders.set(each.path, each.handle);
            }
          }
          for (const file of files) {
            const handle = inFolders.get(file.webkitRelativePath);
            if (handle) hold(file, handle);
          }
          return files;
        },
      );
    },
    async remember(file) {
      const handle = held.get(file);
      if (!handle) return null;
      const ref = crypto.randomUUID();
      try {
        await store.set(ref, handle);
      } catch {
        return null;
      }
      return ref;
    },
    async open(ref) {
      const handle = await store.get(ref).catch(() => undefined);
      if (!handle) return 'missing';
      if (!(await allowed(handle))) return 'needs-permission';
      try {
        return await handle.getFile();
      } catch (error) {
        return (error as Error).name === 'NotAllowedError'
          ? 'needs-permission'
          : 'missing';
      }
    },
    async has(ref) {
      const handle = await store.get(ref).catch(() => undefined);
      if (!handle) return false;
      if (!(await allowed(handle))) return true;
      try {
        // What the file is, not what is in it: nothing of it is read.
        await handle.getFile();
        return true;
      } catch (error) {
        return (error as Error).name === 'NotAllowedError';
      }
    },
    async stamp(ref) {
      const handle = await store.get(ref).catch(() => undefined);
      if (!handle || !(await allowed(handle))) return null;
      const file = await handle.getFile().catch(() => null);
      return file && { size: file.size, modified: file.lastModified };
    },
    // A handle doesn't say which folder its file is in.
    moved: async () => ({}),
    async request(ref) {
      const handle = await store.get(ref).catch(() => undefined);
      if (!handle) return false;
      if (!handle.requestPermission) return true;
      return (await handle.requestPermission({ mode: 'read' })) === 'granted';
    },
    async forget(ref) {
      await store.delete(ref).catch(() => {});
    },
  };
}
