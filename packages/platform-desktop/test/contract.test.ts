import { mkdirSync, mkdtempSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir, totalmem } from 'node:os';
import { basename, dirname, join } from 'node:path';
import type { WatchedFolders } from '@photo/platform';
import {
  documentFilesContract,
  fileStoreContract,
  machineContract,
  openedFilesContract,
  photoSourcesContract,
  saveFoldersContract,
  sidecarsContract,
  watchedFoldersContract,
} from '@photo/platform/contract';
import { expect, it, vi } from 'vitest';

import {
  createDiskFiles,
  createDocumentWriter,
  createFolderWatcher,
  createFolderWriter,
  createMachineInfo,
  createPhotoKeeper,
  type WholeWrite,
} from '../main';
import {
  createDesktopFileStore,
  createDesktopMachine,
  createDesktopPlatform,
  type DesktopBridge,
  type OpenedFile,
  PART,
} from '../src';

/** Files written in parts, the IPC left out. */
function partWrites() {
  const writes = new Map<number, WholeWrite>();
  /** The size of every part that crossed. */
  const crossed: number[] = [];
  return {
    crossed,
    add(whole: WholeWrite) {
      const id = writes.size + 1;
      writes.set(id, whole);
      return id;
    },
    parts: {
      write: async (id: number, part: Uint8Array) => {
        crossed.push(part.length);
        await writes.get(id)?.write(part);
      },
      finish: async (id: number) => writes.get(id)?.finish(),
      abort: async (id: number) => writes.get(id)?.abort(),
    },
  };
}

/** The bridge's document saves over `writer`, the IPC left out. */
function partsOver(writer: ReturnType<typeof createDocumentWriter>) {
  const { add, parts } = partWrites();
  return {
    async saveDocument(fileName: string, path: string | null) {
      const started = await writer.start(fileName, path);
      return started && { id: add(started.whole), path: started.path };
    },
    parts,
  };
}

/** The window's file store over a new data folder, the IPC left out. */
function diskStore() {
  const root = mkdtempSync(join(tmpdir(), 'photo-files-'));
  const files = createDiskFiles(root);
  const { add, parts, crossed } = partWrites();
  const written: number[] = [];
  const store = createDesktopFileStore(
    {
      ...files,
      write: (path, data) => {
        written.push(data.length);
        return files.write(path, data);
      },
      startWrite: async (path) => add(await files.startWrite(path)),
    },
    parts,
  );
  return { root, store, crossed, written };
}

// The window's file store over the main process's disk files, with the IPC
// in between left out: the same contract as the browser's and memory's.
fileStoreContract('desktop', () => diskStore().store);

it('writes a large file a part at a time, a small one at once', async () => {
  const { root, store, crossed, written } = diskStore();
  await store.write('luts/small', new Blob([new Uint8Array(PART)]));
  expect([crossed, written]).toEqual([[], [PART]]);
  await store.write('luts/large', new Blob([new Uint8Array(PART * 2 + 5)]));
  expect(crossed).toEqual([PART, PART, 5]);
  expect(written).toEqual([PART]);
  expect(readdirSync(join(root, 'luts')).sort()).toEqual(['large', 'small']);
});

it('reads a large file a part at a time, and again when another is put in its place', async () => {
  const root = mkdtempSync(join(tmpdir(), 'photo-files-'));
  const files = createDiskFiles(root);
  /** The size of every part that crossed. */
  const crossed: number[] = [];
  let change: (() => Promise<void>) | null = null;
  const store = createDesktopFileStore(
    {
      ...files,
      open: async (path) => {
        const file = await files.open(path);
        crossed.push(file?.data.length ?? 0);
        return file;
      },
      read: async (path, at, modified) => {
        await change?.();
        change = null;
        const part = await files.read(path, at, modified);
        crossed.push(part?.length ?? 0);
        return part;
      },
      startWrite: async () => 0,
    },
    partWrites().parts,
  );
  const size = PART * 2 + 7;
  await files.write(
    'models/sky/model.onnx',
    new Uint8Array(size).map((_, i) => i % 251),
  );
  const file = await store.read('models/sky/model.onnx');
  expect(crossed).toEqual([PART, PART, 7]);
  expect([file?.name, file?.size]).toEqual(['model.onnx', size]);
  expect(new Uint8Array((await file?.arrayBuffer()) ?? [])[size - 1]).toBe(
    (size - 1) % 251,
  );

  change = () =>
    files.write('models/sky/model.onnx', new Uint8Array(3).fill(9));
  const now = await store.read('models/sky/model.onnx');
  expect([...new Uint8Array((await now?.arrayBuffer()) ?? [])]).toEqual([
    9, 9, 9,
  ]);
  // What it takes is told without a byte of it.
  crossed.length = 0;
  expect(await store.size('models/sky/model.onnx')).toBe(3);
  expect(crossed).toEqual([]);
});

it('leaves the file there was when a part of the new one fails', async () => {
  const root = mkdtempSync(join(tmpdir(), 'photo-files-'));
  const files = createDiskFiles(root);
  const { add, parts } = partWrites();
  let sent = 0;
  const store = createDesktopFileStore(
    { ...files, startWrite: async (path) => add(await files.startWrite(path)) },
    {
      ...parts,
      write: async (id, part) => {
        if (++sent === 2)
          throw new Error('ENOSPC: no space left on device, write');
        await parts.write(id, part);
      },
    },
  );
  await store.write('luts/table', 'the one there was');
  await expect(
    store.write('luts/table', new Blob([new Uint8Array(PART * 2)])),
  ).rejects.toThrow(/full/);
  expect(await (await store.read('luts/table'))?.text()).toBe(
    'the one there was',
  );
  expect(readdirSync(join(root, 'luts'))).toEqual(['table']);
});

it('names nothing outside the data folder', async () => {
  const files = createDiskFiles(mkdtempSync(join(tmpdir(), 'photo-files-')));
  await expect(files.open('../secret')).rejects.toThrow(/Not a path/);
  await expect(files.read('../secret', 0, 0)).rejects.toThrow(/Not a path/);
  await expect(files.size('../secret')).rejects.toThrow(/Not a path/);
  await expect(files.write('a/../../b', 'x')).rejects.toThrow(/Not a path/);
  await expect(files.remove('..')).rejects.toThrow(/Not a path/);
});

// The machine as main reads it (the IPC in between left out); no window
// here, so no scratch folder.
machineContract('desktop', () =>
  createDesktopMachine(() => createMachineInfo(tmpdir())),
);

it('tells the real RAM and the free disk', async () => {
  const machine = createDesktopMachine(() => createMachineInfo(tmpdir()));
  expect(await machine.memory()).toBe(totalmem());
  expect(await machine.freeDisk()).toBeGreaterThan(0);
});

// Files the app hands over, through a stand-in for the preload bridge that,
// like the app, keeps them until the window listens.
openedFilesContract('desktop', () => {
  let listener: ((files: OpenedFile[]) => void) | null = null;
  const kept: OpenedFile[][] = [];
  const bridge = {
    onOpenFiles(next: (files: OpenedFile[]) => void) {
      listener = next;
      for (const files of kept.splice(0)) next(files);
      return () => {};
    },
  } as unknown as DesktopBridge;
  const { opened } = createDesktopPlatform(() => bridge);
  return {
    opened,
    async open(files) {
      const crossing = await Promise.all(
        files.map(async (file) => ({
          name: file.name,
          type: file.type,
          data: new Uint8Array(await file.arrayBuffer()),
        })),
      );
      if (listener) listener(crossing);
      else kept.push(crossing);
    },
  };
});

// Documents over the main process's writer, the save dialog standing in as
// "the person picks this folder", and the app opening a project from disk.
documentFilesContract('desktop', () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-documents-'));
  const writer = createDocumentWriter({
    pick: async (fileName) => join(folder, fileName),
  });
  let deliver: ((files: OpenedFile[]) => void) | null = null;
  const { saveDocument, parts } = partsOver(writer);
  const bridge = {
    saveDocument,
    parts,
    onOpenFiles(next: (files: OpenedFile[]) => void) {
      deliver = next;
      return () => {};
    },
  } as unknown as DesktopBridge;
  const platform = createDesktopPlatform(() => bridge);
  return {
    documents: platform.documents,
    async read(place) {
      try {
        return new Blob([await readFile(place.id)]);
      } catch {
        return null;
      }
    },
    async open(name, data) {
      const path = join(mkdtempSync(join(tmpdir(), 'photo-opened-')), name);
      const bytes = new Uint8Array(await data.arrayBuffer());
      await writeFile(path, bytes);
      writer.allow(path);
      const got = new Promise<File>((resolve) => {
        const stop = platform.opened.listen((files) => {
          stop();
          resolve(files[0]);
        });
      });
      deliver?.([{ name, type: '', data: bytes, path, document: true }]);
      return got;
    },
  };
});

// Folders for an export over the main process's writer, the folder dialog
// standing in as a new folder each time.
saveFoldersContract('desktop', () => {
  const root = mkdtempSync(join(tmpdir(), 'photo-exports-'));
  let isCanceled = false;
  let isFailing = false;
  let count = 0;
  const app = () => {
    const writer = createFolderWriter({
      listFile: join(root, 'export-folders.json'),
      async pick() {
        if (isCanceled) {
          isCanceled = false;
          return null;
        }
        const folder = join(root, `exports ${++count}`);
        mkdirSync(folder);
        return folder;
      },
    });
    const { add, parts } = partWrites();
    const bridge = {
      folders: {
        ...writer,
        startWrite: async (folder: string, path: string) =>
          add(await writer.start(folder, path)),
      },
      parts: {
        ...parts,
        async finish(id: number) {
          if (isFailing) {
            isFailing = false;
            throw new Error('ENOSPC: no space left on device, write');
          }
          return parts.finish(id);
        },
      },
    } as unknown as DesktopBridge;
    const { folders } = createDesktopPlatform(() => bridge);
    if (!folders) throw new Error('no folders');
    return folders;
  };
  return {
    folders: app(),
    read: ({ id }, path) => readFile(join(id, path), 'utf8').catch(() => null),
    cancel: () => {
      isCanceled = true;
    },
    reopened: app,
    fail: () => {
      isFailing = true;
    },
  };
});

it('asks before writing a document anywhere it was not saved or opened', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-documents-'));
  const asked: string[] = [];
  const writer = createDocumentWriter({
    pick: async (fileName) => {
      asked.push(fileName);
      return null;
    },
  });
  const elsewhere = join(folder, 'elsewhere.toollyst');
  expect(await writer.start('x.toollyst', elsewhere)).toBe(null);
  expect(asked).toEqual(['x.toollyst']);
  await expect(readFile(elsewhere)).rejects.toThrow();
});

// Photos the app opened from disk, through the main process's keeper and a
// stand-in bridge (the preload script's own path reading needs Electron).
photoSourcesContract('desktop', () => {
  const keeper = createPhotoKeeper(
    join(mkdtempSync(join(tmpdir(), 'photo-data-')), 'photo-sources.json'),
  );
  let deliver: ((files: OpenedFile[]) => void) | null = null;
  const bridge = {
    onOpenFiles(next: (files: OpenedFile[]) => void) {
      deliver = next;
      return () => {};
    },
    photos: {
      remember: async (_file: File, openedPath: string | null) =>
        openedPath ? keeper.remember(openedPath, 'opened') : null,
      open: keeper.open,
      read: keeper.read,
      has: keeper.has,
      stamp: keeper.stamp,
      moved: keeper.moved,
      forget: keeper.forget,
    },
  } as unknown as DesktopBridge;
  const platform = createDesktopPlatform(() => bridge);
  const paths = new WeakMap<File, string>();
  /** The system opens the file at `path` with the app. */
  const openedAt = async (path: string) => {
    keeper.opened(path);
    const got = new Promise<File>((resolve) => {
      const stop = platform.opened.listen((files) => {
        stop();
        resolve(files[0]);
      });
    });
    const data = new Uint8Array(await readFile(path));
    deliver?.([{ name: basename(path), type: 'image/jpeg', data, path }]);
    const file = await got;
    paths.set(file, path);
    return file;
  };
  return {
    sources: platform.photos,
    async opened(name, data) {
      const path = join(mkdtempSync(join(tmpdir(), 'photo-opened-')), name);
      await writeFile(path, data);
      return openedAt(path);
    },
    async folder(files) {
      const base = mkdtempSync(join(tmpdir(), 'photo-folder-'));
      const opened: File[] = [];
      for (const { path, data } of files) {
        await mkdir(dirname(join(base, 'was', path)), { recursive: true });
        await writeFile(join(base, 'was', path), data);
        opened.push(await openedAt(join(base, 'was', path)));
      }
      return {
        files: opened,
        async move() {
          await rename(join(base, 'was'), join(base, 'is'));
          return openedAt(join(base, 'is', files[0].path));
        },
      };
    },
    change: (file, data) => writeFile(paths.get(file) ?? '', data),
    remove: (file) => rm(paths.get(file) ?? '', { force: true }),
  };
});

it('reads no photo the app was not given', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-data-'));
  const secret = join(folder, 'secret.jpg');
  await writeFile(secret, 'x');
  const keeper = createPhotoKeeper(join(folder, 'photo-sources.json'));
  expect(await keeper.remember(secret, 'opened')).toBeNull();
  expect(await keeper.open(secret)).toBeNull();
});

it('opens a remembered file a part at a time, as it is at the end', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-data-'));
  const path = join(folder, 'large.cube');
  const size = PART * 2 + 7;
  const data = new Uint8Array(size).map((_, i) => i % 251);
  await writeFile(path, data);
  const keeper = createPhotoKeeper(join(folder, 'photo-sources.json'));
  await keeper.remember(path, 'picked');
  const crossed: number[] = [];
  let change: (() => Promise<void>) | null = null;
  const bridge = {
    photos: {
      open: async (ref: string) => {
        const photo = await keeper.open(ref);
        crossed.push(photo?.data.length ?? 0);
        return photo;
      },
      read: async (ref: string, at: number, modified: number) => {
        await change?.();
        change = null;
        const part = await keeper.read(ref, at, modified);
        crossed.push(part?.length ?? 0);
        return part;
      },
    },
  } as unknown as DesktopBridge;
  const { photos } = createDesktopPlatform(() => bridge);
  const read = async () => {
    const file = await photos.open(path);
    if (typeof file === 'string') throw new Error(file);
    return file;
  };
  const file = await read();
  expect(crossed).toEqual([PART, PART, 7]);
  expect([file.name, file.size]).toEqual(['large.cube', size]);
  expect(Buffer.compare(Buffer.from(await file.arrayBuffer()), data)).toBe(0);

  // Saved over while it is read: read again, never half of each.
  const other = new Uint8Array(PART + 3).fill(5);
  change = () => writeFile(path, other);
  const now = await read();
  expect(Buffer.compare(Buffer.from(await now.arrayBuffer()), other)).toBe(0);

  // Gone while it is read.
  change = () => rm(path);
  expect(await photos.open(path)).toBe('missing');
});

it('remembers a folder of hundreds in a few writes of its list', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-data-'));
  const list = join(folder, 'photo-sources.json');
  const keeper = createPhotoKeeper(list);
  const written = vi.spyOn(JSON, 'stringify');
  const paths = Array.from({ length: 300 }, (_, i) =>
    join(folder, `${i}.cube`),
  );
  await Promise.all(paths.map((path) => keeper.remember(path, 'picked')));
  expect(written.mock.calls.length).toBeLessThan(10);
  written.mockRestore();
  // All of them are there when the last is remembered.
  expect(JSON.parse(await readFile(list, 'utf8'))).toEqual(paths);
});

it('remembers photos across launches', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-data-'));
  const photo = join(folder, 'beach.jpg');
  await writeFile(photo, new Uint8Array([1, 2]));
  const list = join(folder, 'photo-sources.json');
  const first = createPhotoKeeper(list);
  const ref = await first.remember(photo, 'picked');
  expect(ref).toBe(photo);
  const again = await createPhotoKeeper(list).open(photo);
  expect([...(again?.data ?? [])]).toEqual([1, 2]);
  expect(again?.name).toBe('beach.jpg');
});

// Folders watched by the main process, the folder dialog standing in as a
// new folder each time.
watchedFoldersContract('desktop', () => {
  const root = mkdtempSync(join(tmpdir(), 'photo-watched-'));
  let isCanceled = false;
  let count = 0;
  const keeper = createPhotoKeeper(join(root, 'photo-sources.json'));
  const app = () => {
    const watcher = createFolderWatcher({
      listFile: join(root, 'watched-folders.json'),
      async pick() {
        if (isCanceled) {
          isCanceled = false;
          return null;
        }
        const folder = join(root, `inbox ${++count}`);
        mkdirSync(folder);
        return folder;
      },
      remember(path) {
        keeper.opened(path);
        return keeper.remember(path, 'opened');
      },
    });
    const bridge = {
      watched: watcher,
      photos: {
        ...keeper,
        remember: async (_file: File, openedPath: string | null) =>
          openedPath ? keeper.remember(openedPath, 'opened') : null,
      },
    } as unknown as DesktopBridge;
    return createDesktopPlatform(() => bridge);
  };
  const { watched, photos } = app();
  if (!watched) throw new Error('no folders');
  return {
    watched,
    photos,
    async put({ id }, path, data) {
      await mkdir(dirname(join(id, path)), { recursive: true });
      await writeFile(join(id, path), data);
    },
    take: ({ id }, path) => rm(join(id, path)),
    gone: ({ id }) => rm(id, { recursive: true }),
    cancel: () => {
      isCanceled = true;
    },
    reopened: () => app().watched as WatchedFolders,
  };
});

// The .xmp beside a photo the keeper remembers.
sidecarsContract('desktop', () => {
  const root = mkdtempSync(join(tmpdir(), 'photo-beside-'));
  const keeper = createPhotoKeeper(join(root, 'photo-sources.json'));
  const { sidecars } = createDesktopPlatform(
    () => ({ photos: keeper }) as unknown as DesktopBridge,
  );
  if (!sidecars) throw new Error('no sidecars');
  return {
    sidecars,
    async photo(name) {
      const path = join(root, name);
      await writeFile(path, 'a photo');
      return (await keeper.remember(path, 'picked')) ?? '';
    },
    beside: (ref, name) =>
      readFile(join(dirname(ref), name), 'utf8').catch(() => null),
    put: (ref, name, text) => writeFile(join(dirname(ref), name), text),
  };
});
