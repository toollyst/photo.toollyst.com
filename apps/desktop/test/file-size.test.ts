import { describe, expect, it } from 'vitest';

import { fileFits, ONE_READ } from '../electron/file-size';

const GB = 1024 ** 3;

describe('a file’s size (RT-139: was 512 MB, past it skipped without a word)', () => {
  it('opens a file far past 512 MB when the machine holds it', () => {
    expect(fileFits('Big.psb', 1.5 * GB, 32 * GB)).toEqual({ fits: true });
  });

  it('says why when the machine’s memory can’t hold it', () => {
    const fit = fileFits('Huge.tif', 7 * GB, 8 * GB);
    expect(fit.fits).toBe(false);
    expect(!fit.fits && fit.why).toBe(
      'Huge.tif is 7.0 GB, more than this computer’s memory can hold at once (5.6 GB).',
    );
  });

  it('says why when it is too large to read in one piece (tiles, G11)', () => {
    const fit = fileFits('Poster.psb', ONE_READ + 1, 64 * GB);
    expect(fit.fits).toBe(false);
    expect(!fit.fits && fit.why).toMatch(/can’t be read in one piece yet/);
    expect(fileFits('Poster.psb', ONE_READ, 64 * GB).fits).toBe(true);
  });
});
