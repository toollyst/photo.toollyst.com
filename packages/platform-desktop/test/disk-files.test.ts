import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createDiskFiles, writeWholeSync } from '../main';

/*
 * Files in the data folder are written whole, one write of a file at a
 * time: writes that cross never share a half-written file or land out of
 * order (RT-76, RT-62).
 */

const folder = () => mkdtempSync(join(tmpdir(), 'photo-disk-'));

describe('the data folder’s files (RT-76)', () => {
  it('takes many writes of one file at once, the last one landing', async () => {
    const root = folder();
    const files = createDiskFiles(root);
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        files.write('library/collections.json', `version ${i}`),
      ),
    );
    expect(readFileSync(join(root, 'library/collections.json'), 'utf8')).toBe(
      'version 19',
    );
    // Nothing half-written is left beside it.
    expect(readdirSync(join(root, 'library'))).toEqual(['collections.json']);
  });
});

describe('writing a whole file at once (RT-62)', () => {
  it('replaces it whole, only the owner reading it, nothing left beside it', () => {
    const root = folder();
    const file = join(root, 'agents.json');
    writeWholeSync(file, '[1]', 0o600);
    writeWholeSync(file, '[1, 2]', 0o600);
    expect(readFileSync(file, 'utf8')).toBe('[1, 2]');
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(root)).toEqual(['agents.json']);
  });
});

describe('a write that fails (RT-181)', () => {
  // Data the file system refuses after the file beside it was opened.
  const refused = {} as unknown as string;

  it('leaves the old file and nothing beside it', async () => {
    const root = folder();
    const files = createDiskFiles(root);
    await files.write('works/a/pixels.tif', 'old');
    await expect(files.write('works/a/pixels.tif', refused)).rejects.toThrow();
    expect(readFileSync(join(root, 'works/a/pixels.tif'), 'utf8')).toBe('old');
    expect(readdirSync(join(root, 'works/a'))).toEqual(['pixels.tif']);
  });

  it('leaves nothing beside the main process’s own files either', () => {
    const root = folder();
    const file = join(root, 'agents.json');
    writeWholeSync(file, '[1]');
    expect(() => writeWholeSync(file, refused)).toThrow();
    expect(readFileSync(file, 'utf8')).toBe('[1]');
    expect(readdirSync(root)).toEqual(['agents.json']);
  });

  it('a file half-written by an earlier run is cleared when the files open', async () => {
    const root = folder();
    mkdirSync(join(root, 'works/a'), { recursive: true });
    writeFileSync(join(root, 'works/a/pixels.tif'), 'kept');
    writeFileSync(
      join(
        root,
        'works/a/pixels.tif.0b9c4e2a-1d3f-4a5b-8c6d-7e8f9a0b1c2d.writing',
      ),
      'half',
    );
    const files = createDiskFiles(root);
    await expect
      .poll(() => readdirSync(join(root, 'works/a')))
      .toEqual(['pixels.tif']);
    expect(await files.usage()).toBe(4);
  });
});
