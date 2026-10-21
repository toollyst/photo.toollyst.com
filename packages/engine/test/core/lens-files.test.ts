import { describe, expect, it } from 'vitest';

import { readLensDatabase } from '../../src/core/lens-database';
import {
  LENS_FILES,
  lensFilesFor,
} from '../../src/layers/lens-correction/database';
import { sha256 } from '../../src/models/fetch';
import { LENSFUN_CONTAX } from '../../testing';

describe('lens database files', () => {
  it('looks first in the files of the makers named', () => {
    expect(lensFilesFor('Canon EOS R5 RF24-70mm F2.8 L IS USM')).toEqual(
      expect.arrayContaining(['generic', 'misc', 'slr-canon', 'mil-canon']),
    );
    expect(lensFilesFor('Contax Zeiss 21mm')).toContain('contax');
    expect(lensFilesFor('Contax Zeiss 21mm')).not.toContain('slr-canon');
    expect(LENS_FILES).toHaveLength(56);
  });

  it('has the stand-in byte for byte as the engine pins it', async () => {
    expect(await sha256(new TextEncoder().encode(LENSFUN_CONTAX))).toBe(
      '5eba12e6fd4913470afb6fe25fee47a263084b6cec830297273909872f47669a',
    );
    expect(readLensDatabase(LENSFUN_CONTAX).lenses).toHaveLength(3);
  });
});
