import { mkdtempSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  documentFilesContract,
  fileStoreContract,
  openedFilesContract,
} from '@photo/platform/contract';
import { expect, it } from 'vitest';

import { createDiskFiles, createDocumentWriter } from '../main';
import {
  createDesktopFileStore,
  createDesktopPlatform,
  type DesktopBridge,
  type OpenedFile,
} from '../src';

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
  const bridge = {
    saveDocument: writer.save,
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
      deliver?.([{ name, type: '', data: bytes, path }]);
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
  expect(await writer.save('x.toollyst', new Uint8Array([1]), elsewhere)).toBe(
    null,
  );
  expect(asked).toEqual(['x.toollyst']);
  await expect(readFile(elsewhere)).rejects.toThrow();
});
