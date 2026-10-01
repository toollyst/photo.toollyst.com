import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { fileStoreContract } from '@photo/platform/contract';
import { expect, it } from 'vitest';

import { createDiskFiles } from '../main';
import { createDesktopFileStore } from '../src';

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
