import { afterEach, describe, expect, it } from 'vitest';

import {
  drawsItalics,
  hasItalics,
  heldFont,
  heldFontBytes,
  localFontName,
  readableFont,
  readLocalFontsWith,
  slanted,
  weightFor,
} from '../../src/layers/text/fonts';
import { fontFamilyOf } from '../../src/layers/text/layout';
import { fontsourceCss } from '../../src/layers/text/outline-fonts';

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

describe('Google families', () => {
  it('draw a weight they lack from the nearest they have', () => {
    expect(weightFor('Inter', 100)).toBe(100);
    expect(weightFor('Lato', 500)).toBe(400);
    expect(weightFor('Lato', 200)).toBe(100);
    expect(weightFor('Oswald', 900)).toBe(700);
    expect(weightFor('Bebas Neue', 700)).toBe(400);
  });

  it('draw italic in their own italics, other fonts slanted', () => {
    expect(hasItalics('g:Inter')).toBe(true);
    expect(hasItalics('g:Oswald')).toBe(false);
    expect(hasItalics('serif')).toBe(false);
    expect(hasItalics('a:face')).toBe(false);
    expect(drawsItalics({ font: 'g:Lora', italic: true })).toBe(true);
    expect(drawsItalics({ font: 'g:Lora', italic: false })).toBe(false);
    expect(slanted({ font: 'g:Lora', italic: true })).toBe(false);
    expect(slanted({ font: 'g:Oswald', italic: true })).toBe(true);
    expect(slanted({ font: 'sans', italic: true })).toBe(true);
  });

  it('have their italic files on Fontsource', () => {
    expect(fontsourceCss('Work Sans', 300, true)).toMatch(
      /@fontsource\/work-sans@[\d.]+\/300-italic\.css$/,
    );
    expect(fontsourceCss('Work Sans', 300)).toMatch(/\/300\.css$/);
  });
});
