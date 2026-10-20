import { afterEach, describe, expect, it } from 'vitest';

import {
  heldFont,
  heldFontBytes,
  localFontName,
  readableFont,
  readLocalFontsWith,
} from '../../src/layers/text/fonts';
import { fontFamilyOf } from '../../src/layers/text/layout';

describe('installed fonts', () => {
  afterEach(() => readLocalFontsWith(null));

  it('are named by their PostScript name, never a file', () => {
    expect(localFontName('l:Avenir-Book')).toBe('Avenir-Book');
    expect(localFontName('l:')).toBeNull();
    expect(localFontName('g:Inter')).toBeNull();
    expect(heldFont('l:Avenir-Book')).toEqual({
      kind: 'local',
      name: 'Avenir-Book',
    });
    expect(heldFont('a:face')).toEqual({ kind: 'file', id: 'face' });
    expect(heldFont('sans')).toBeNull();
    expect(readableFont('l:Avenir-Book')).toBe(true);
  });

  it('draw in a family of their own, the device’s sans after it', () => {
    expect(fontFamilyOf('l:Avenir-Book')).toMatch(/^"tl-Avenir-Book", /);
    expect(fontFamilyOf('a:face')).toMatch(/^"tf-face", /);
  });

  it('are read from the device by name, nothing when it has none', async () => {
    readLocalFontsWith((name) =>
      name === 'Avenir-Book' ? new Blob([new Uint8Array([1, 2, 3])]) : null,
    );
    const bytes = await heldFontBytes({ kind: 'local', name: 'Avenir-Book' });
    expect([...new Uint8Array(bytes as ArrayBuffer)]).toEqual([1, 2, 3]);
    expect(await heldFontBytes({ kind: 'local', name: 'Gone' })).toBeNull();
    readLocalFontsWith(() => Promise.reject(new Error('no access')));
    expect(
      await heldFontBytes({ kind: 'local', name: 'Avenir-Book' }),
    ).toBeNull();
  });
});
