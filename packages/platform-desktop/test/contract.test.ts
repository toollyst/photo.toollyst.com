import { mkdtempSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';

import {
  documentFilesContract,
  fileSaverContract,
  fileStoreContract,
  machineContract,
  openedFilesContract,
  photoSourcesContract,
} from '@photo/platform/contract';
import { expect, it } from 'vitest';

import {
  createDiskFiles,
  createDocumentWriter,
  createMachineInfo,
  createPhotoKeeper,
  startReplacing,
  type WholeWrite,
} from '../main';
import {
  createDesktopFileStore,
  createDesktopMachine,
  createDesktopPlatform,
  type DesktopBridge,
  type OpenedFile,
} from '../src';

/** The bridge's document saves over `writer`, the IPC left out. */
function partsOver(writer: ReturnType<typeof createDocumentWriter>) {
  const writes = new Map<number, WholeWrite>();
  return {
    async saveDocument(fileName: string, path: string | null) {
      const started = await writer.start(fileName, path);
      if (!started) return null;
      const id = writes.size + 1;
      writes.set(id, started.whole);
      return { id, path: started.path };
    },
    parts: {
      write: async (id: number, part: Uint8Array) =>
        writes.get(id)?.write(part),
      finish: async (id: number) => writes.get(id)?.finish(),
      abort: async (id: number) => writes.get(id)?.abort(),
    },
  };
}

// Files saved through the app's dialog and its writes in parts, the IPC left
// out but for what it does to an error: its words come over, no more.
fileSaverContract('desktop', () => {
  const folder = mkdtempSync(join(tmpdir(), 'photo-saves-'));
  const writes = new Map<number, WholeWrite>();
  let canceled = false;
  let full = false;
  const bridge = {
    async saveFile(fileName: string) {
      if (canceled) return null;
      const id = writes.size + 1;
      writes.set(id, await startReplacing(join(folder, fileName)));
      return id;
    },
    parts: {
      async write(id: number, part: Uint8Array) {
        if (full) {
          throw new Error(
            "Error invoking remote method 'part-write': Error: ENOSPC: no space left on device, write",
          );
        }
        await writes.get(id)?.write(part);
      },
      finish: async (id: number) => writes.get(id)?.finish(),
      abort: async (id: number) => writes.get(id)?.abort(),
    },
  } as unknown as DesktopBridge;
  return {
    saver: createDesktopPlatform(() => bridge).saver,
    async saved(name) {
      try {
        return new Blob([await readFile(join(folder, name))]);
      } catch {
        return null;
      }
    },
    cancel: () => {
      canceled = true;
    },
    fill: () => {
      full = true;
    },
  };
});

// The window's file store over the main process's disk files, with the IPC
// in between left out: the same contract as the browser's and memory's.
fileStoreContract('desktop', () =>
  createDesktopFileStore(
    createDiskFiles(mkdtempSync(join(tmpdir(), 'photo-files-'))),
  ),
);

it('names nothing outside the data folder', async () => {
  const files = createDiskFiles(mkdtempSync(join(tmpdir(), 'photo-files-')));
  await expect(files.read('../secret')).rejects.toThrow(/Not a path/);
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
      forget: keeper.forget,
    },
  } as unknown as DesktopBridge;
  const platform = createDesktopPlatform(() => bridge);
  const paths = new WeakMap<File, string>();
  return {
    sources: platform.photos,
    async opened(name, data) {
      const path = join(mkdtempSync(join(tmpdir(), 'photo-opened-')), name);
      await writeFile(path, data);
      keeper.opened(path);
      const got = new Promise<File>((resolve) => {
        const stop = platform.opened.listen((files) => {
          stop();
          resolve(files[0]);
        });
      });
      deliver?.([{ name, type: 'image/jpeg', data, path }]);
      const file = await got;
      paths.set(file, path);
      return file;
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
