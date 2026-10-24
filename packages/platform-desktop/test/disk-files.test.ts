import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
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
