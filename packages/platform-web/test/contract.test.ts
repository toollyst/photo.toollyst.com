import type { FileSaver } from '@photo/platform';
import {
  documentFilesContract,
  fileSaverContract,
  machineContract,
  photoSourcesContract,
} from '@photo/platform/contract';
import { afterEach, expect, it, vi } from 'vitest';

import { createWebDocumentFiles } from '../src/document-files';
import { createWebFileSaver } from '../src/file-saver';
import { createWebMachine } from '../src/machine';
import {
  createWebPhotoSources,
  type FolderHandle,
  type HandleStore,
  type PhotoHandle,
} from '../src/photo-sources';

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

// The browser's downloads, with a stand-in for the page: a link clicked
// is a download of what its URL names. The browser asks nothing the page
// hears of, and says nothing of a full disk.
afterEach(() => vi.unstubAllGlobals());
fileSaverContract('web', () => {
  const urls = new Map<string, Blob>();
  const downloads = new Map<string, Blob>();
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, {
      createObjectURL: (data: Blob) => {
        const url = `blob:${urls.size}`;
        urls.set(url, data);
        return url;
      },
      revokeObjectURL: (url: string) => void urls.delete(url),
    }),
  );
  vi.stubGlobal('document', {
    createElement: () => {
      const link = {
        href: '',
        download: '',
        click() {
          const data = urls.get(link.href);
          if (data) downloads.set(link.download, data);
        },
      };
      return link;
    },
  });
  return {
    saver: createWebFileSaver(),
    saved: async (name) => downloads.get(name) ?? null,
    cancel: null,
    fill: null,
  };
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
