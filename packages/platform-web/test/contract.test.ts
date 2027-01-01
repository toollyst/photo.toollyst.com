import type { FileSaver } from '@photo/platform';
import {
  documentFilesContract,
  machineContract,
  photoSourcesContract,
  saveFoldersContract,
} from '@photo/platform/contract';
import { expect, it } from 'vitest';

import { createWebDocumentFiles } from '../src/document-files';
import { createWebMachine } from '../src/machine';
import {
  createWebPhotoSources,
  type FolderHandle,
  type HandleStore,
  type PhotoHandle,
} from '../src/photo-sources';
import {
  createWebSaveFolders,
  type WriteHandle,
  type WriteHandleStore,
} from '../src/save-folders';

// Documents over the browser's downloads, with the download recorded in
// place of the link: each save is a download of that name.
documentFilesContract('web', () => {
  const downloads: { name: string; data: Blob }[] = [];
  const saver: FileSaver = {
    save: async (data, name) => {
      downloads.push({ name, data });
      return true;
    },
    canShare: () => false,
    share: async () => {},
  };
  return {
    documents: createWebDocumentFiles(saver),
    read: async (place) =>
      downloads.findLast((download) => download.name === place.name)?.data ??
      null,
    // A page opens nothing it can write back.
    open: async () => null,
  };
});

// Folders over directory handles, with stand-ins for the browser: a file
// takes a write only when it is closed, and is there, empty, from the time
// it is asked for.
saveFoldersContract('web', () => {
  type Folder = { files: Map<string, string>; folders: Map<string, Folder> };
  const disk = new Map<string, Folder>();
  let isCanceled = false;
  let isFailing = false;
  const none = () => new DOMException('None.', 'NotFoundError');
  const handleOf = (name: string, folder: Folder): WriteHandle => ({
    kind: 'directory',
    name,
    async *values() {
      for (const each of folder.files.keys()) {
        yield { kind: 'file' as const, name: each };
      }
      for (const each of folder.folders.keys()) {
        yield { kind: 'directory' as const, name: each };
      }
    },
    async getDirectoryHandle(inside, options) {
      const there = folder.folders.get(inside);
      if (!there && !options?.create) throw none();
      const next = there ?? { files: new Map(), folders: new Map() };
      folder.folders.set(inside, next);
      return handleOf(inside, next);
    },
    async getFileHandle(file, options) {
      if (!folder.files.has(file)) {
        if (!options?.create) throw none();
        folder.files.set(file, '');
      }
      return {
        async createWritable() {
          let text = '';
          return {
            async write(data) {
              if (isFailing) {
                isFailing = false;
                throw new DOMException('Full.', 'QuotaExceededError');
              }
              text += await data.text();
            },
            close: async () => {
              folder.files.set(file, text);
              changed.set(file, ++clock);
            },
            abort: async () => {},
          };
        },
        getFile: async () => ({
          size: folder.files.get(file)?.length ?? 0,
          lastModified: changed.get(file) ?? 0,
        }),
      };
    },
    removeEntry: async (file) => void folder.files.delete(file),
    requestPermission: async () => 'granted',
  });
  const changed = new Map<string, number>();
  let clock = 0;
  const kept = new Map<string, WriteHandle>();
  const store: WriteHandleStore = {
    get: async (ref) => kept.get(ref),
    set: async (ref, handle) => void kept.set(ref, handle),
  };
  const app = () => {
    const folders = createWebSaveFolders({
      store,
      async picker() {
        if (isCanceled) {
          isCanceled = false;
          throw new DOMException('No.', 'AbortError');
        }
        const name = `exports ${disk.size + 1}`;
        const folder = { files: new Map(), folders: new Map() };
        disk.set(name, folder);
        return handleOf(name, folder);
      },
    });
    if (!folders) throw new Error('no folders');
    return folders;
  };
  return {
    folders: app(),
    async read({ name }, path) {
      const parts = path.split('/');
      const file = parts.pop() ?? '';
      let at = disk.get(name);
      for (const part of parts) at = at?.folders.get(part);
      return at?.files.get(file) ?? null;
    },
    cancel: () => {
      isCanceled = true;
    },
    reopened: app,
    fail: () => {
      isFailing = true;
    },
  };
});

it('has no folders where a page can’t write in them', () => {
  expect(createWebSaveFolders()).toBeUndefined();
});

// Photos over file handles, with stand-ins for the browser: a disk of
// files, handles that read it and ask for permission, the picker that hands
// them out, and a Map in place of IndexedDB.
photoSourcesContract('web', () => {
  type Entry = { name: string; data: Uint8Array; allowed: boolean };
  const disk = new Map<string, Entry>();
  const handleOf = (path: string): PhotoHandle => ({
    kind: 'file',
    name: path.split('/').at(-1) ?? path,
    async getFile() {
      const entry = disk.get(path);
      if (!entry) throw new DOMException('Gone.', 'NotFoundError');
      if (!entry.allowed) throw new DOMException('No.', 'NotAllowedError');
      return new File([entry.data as Uint8Array<ArrayBuffer>], entry.name);
    },
    queryPermission: async () =>
      disk.get(path)?.allowed === false ? 'prompt' : 'granted',
    async requestPermission() {
      const entry = disk.get(path);
      if (entry) entry.allowed = true;
      return 'granted';
    },
  });
  const kept = new Map<string, PhotoHandle>();
  const store: HandleStore = {
    get: async (ref) => kept.get(ref),
    set: async (ref, handle) => void kept.set(ref, handle),
    delete: async (ref) => void kept.delete(ref),
  };
  let next: PhotoHandle[] = [];
  let nextFolder: FolderHandle | null = null;
  const sources = createWebPhotoSources({
    store,
    picker: () => async () => next,
    folderPicker: () => async () => {
      if (!nextFolder) throw new DOMException('Closed.', 'AbortError');
      return nextFolder;
    },
  });
  // A folder of handles over the disk, its subfolders made from the paths.
  const folderOf = (
    name: string,
    paths: string[],
    at: string,
  ): FolderHandle => ({
    kind: 'directory',
    name,
    async *values() {
      const names = new Set(paths.map((path) => path.split('/')[0]));
      for (const each of names) {
        const inside = paths
          .filter((path) => path.startsWith(`${each}/`))
          .map((path) => path.slice(each.length + 1));
        yield inside.length
          ? folderOf(each, inside, `${at}/${each}`)
          : handleOf(`${at}/${each}`);
      }
    },
  });
  const paths = new WeakMap<File, string>();
  let count = 0;
  return {
    sources,
    async opened(name, data) {
      const path = `/${++count}/${name}`;
      disk.set(path, { name, data, allowed: true });
      next = [handleOf(path)];
      const [file] =
        (await sources.pick({ extensions: ['.jpg'], multiple: false })) ?? [];
      paths.set(file, path);
      return file;
    },
    nextFolder(files) {
      const [name] = files[0]?.path.split('/') ?? ['folder'];
      const root = `/folder${++count}`;
      for (const { path, data } of files) {
        disk.set(`${root}/${path}`, {
          name: path.split('/').at(-1) ?? path,
          data,
          allowed: true,
        });
      }
      nextFolder = folderOf(
        name,
        files.map(({ path }) => path.slice(name.length + 1)),
        `${root}/${name}`,
      );
    },
    async change(file, data) {
      const entry = disk.get(paths.get(file) ?? '');
      if (entry) entry.data = data;
    },
    async remove(file) {
      disk.delete(paths.get(file) ?? '');
    },
    async revoke(file) {
      const entry = disk.get(paths.get(file) ?? '');
      if (entry) entry.allowed = false;
    },
  };
});

// The device over a stand-in for the browser's navigator: memory in GiB,
// the storage estimate, and the private file system's root.
machineContract('web', () =>
  createWebMachine(() => ({
    deviceMemory: 8,
    storage: {
      estimate: async () => ({ quota: 120 * 1024 ** 3, usage: 3 * 1024 ** 2 }),
      getDirectory: async () =>
        ({
          kind: 'directory',
          getDirectoryHandle: async (name: string) => ({
            kind: 'directory',
            name,
          }),
        }) as unknown as FileSystemDirectoryHandle,
    },
  })),
);
machineContract('web, telling nothing', () => createWebMachine(() => ({})));

it('reads the memory and the free disk the browser tells', async () => {
  const machine = createWebMachine(() => ({
    deviceMemory: 0.5,
    storage: { estimate: async () => ({ quota: 1000, usage: 400 }) },
  }));
  expect(await machine.memory()).toBe(1024 ** 3 / 2);
  expect(await machine.freeDisk()).toBe(600);
  expect(await machine.scratch()).toBeNull();
});
