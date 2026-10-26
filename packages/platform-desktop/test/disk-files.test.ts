import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  createDiskFiles,
  replaceFile,
  startReplacing,
  writeWholeSync,
} from '../main';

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

describe('the person’s own file, replaced (RT-183)', () => {
  const refused = {} as unknown as Uint8Array;
  const bytes = (text: string) => new TextEncoder().encode(text);

  it('is still theirs, byte for byte, when the new one fails to land', async () => {
    const root = folder();
    const file = join(root, 'Photo.jpg');
    writeFileSync(file, 'the original');
    await expect(replaceFile(file, refused)).rejects.toThrow();
    expect(readFileSync(file, 'utf8')).toBe('the original');
    expect(readdirSync(root)).toEqual(['Photo.jpg']);
  });

  it('is replaced whole, keeping who may read it', async () => {
    const root = folder();
    const file = join(root, 'Photo.jpg');
    writeFileSync(file, 'the original');
    chmodSync(file, 0o640);
    await replaceFile(file, bytes('the export'));
    expect(readFileSync(file, 'utf8')).toBe('the export');
    expect(statSync(file).mode & 0o777).toBe(0o640);
    expect(readdirSync(root)).toEqual(['Photo.jpg']);
  });

  it('through a link the person picked, replaces what it points to', async () => {
    const root = folder();
    writeFileSync(join(root, 'real.jpg'), 'the original');
    symlinkSync(join(root, 'real.jpg'), join(root, 'link.jpg'));
    await replaceFile(join(root, 'link.jpg'), bytes('the export'));
    expect(readFileSync(join(root, 'real.jpg'), 'utf8')).toBe('the export');
    expect(readlinkSync(join(root, 'link.jpg'))).toBe(join(root, 'real.jpg'));
  });

  it('refuses a link when asked to, and leaves both as they were', async () => {
    const root = folder();
    writeFileSync(join(root, 'real.jpg'), 'the original');
    symlinkSync(join(root, 'real.jpg'), join(root, 'link.jpg'));
    await expect(
      replaceFile(join(root, 'link.jpg'), bytes('the export'), {
        noLink: true,
      }),
    ).rejects.toMatchObject({ code: 'ELOOP' });
    expect(readFileSync(join(root, 'real.jpg'), 'utf8')).toBe('the original');
    expect(readlinkSync(join(root, 'link.jpg'))).toBe(join(root, 'real.jpg'));
  });
});

describe('the person’s file, replaced in parts (RT-188)', () => {
  const bytes = (text: string) => new TextEncoder().encode(text);

  it('puts the parts in order and replaces the file only when whole', async () => {
    const root = folder();
    const file = join(root, 'Photo.psb');
    writeFileSync(file, 'the original');
    chmodSync(file, 0o640);
    const whole = await startReplacing(file);
    await whole.write(bytes('one, '));
    await whole.write(bytes('two, '));
    // Until it is whole, the person's file is as it was.
    expect(readFileSync(file, 'utf8')).toBe('the original');
    await whole.write(bytes('three'));
    await whole.finish();
    expect(readFileSync(file, 'utf8')).toBe('one, two, three');
    expect(statSync(file).mode & 0o777).toBe(0o640);
    expect(readdirSync(root)).toEqual(['Photo.psb']);
    await expect(whole.write(bytes('more'))).rejects.toThrow(/no longer/);
  });

  it('leaves the person’s file and nothing beside it when stopped', async () => {
    const root = folder();
    const file = join(root, 'Photo.psb');
    writeFileSync(file, 'the original');
    const whole = await startReplacing(file);
    await whole.write(bytes('half'));
    await whole.abort();
    expect(readFileSync(file, 'utf8')).toBe('the original');
    expect(readdirSync(root)).toEqual(['Photo.psb']);
  });

  it('leaves the person’s file when a part fails to land', async () => {
    const root = folder();
    const file = join(root, 'Photo.psb');
    writeFileSync(file, 'the original');
    const whole = await startReplacing(file);
    await whole.write(bytes('half'));
    await expect(whole.write({} as unknown as Uint8Array)).rejects.toThrow();
    await expect(whole.finish()).rejects.toThrow(/no longer/);
    expect(readFileSync(file, 'utf8')).toBe('the original');
    expect(readdirSync(root)).toEqual(['Photo.psb']);
  });
});
