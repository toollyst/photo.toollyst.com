import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  fileStoreContract,
  openedFilesContract,
} from '@photo/platform/contract';
import { expect, it } from 'vitest';

import { createDiskFiles } from '../main';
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
