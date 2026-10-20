import { describe, expect, test } from 'vitest';

import {
  addFontFile,
  documentAssets,
  editStepProps,
  fontFileOf,
  fontFilesOf,
  readDocument,
  removeFontFile,
  savedDocument,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

const FACE = { id: 'face', name: '', family: 'Brand Sans', style: 'Bold' };

describe('font files', () => {
  test('a photo holds a font file once, named from it, and text set in it keeps it', () => {
    const added = addFontFile(EMPTY, FACE);
    if (!added) throw new Error('not added');
    expect(added.result).toBe('a:face');
    const held = after(EMPTY, added);
    expect(fontFilesOf(held)).toEqual([{ ...FACE, name: 'Brand Sans Bold' }]);
    expect(addFontFile(held, FACE)).toBeNull();

    const texted = layered(held, 'layer:text', {
      values: { text: 'Sale', font: added.result },
    });
    expect(fontFileOf(texted.photo, 'a:face')?.family).toBe('Brand Sans');
    expect(documentAssets(texted.photo)).toEqual(['face']);
    // In use, it stays; once no text is set in it, it can go.
    expect(removeFontFile(texted.photo, 'face')).toBeNull();
    const other = editStepProps(texted.photo, texted.id, [
      ['layer.font', 'serif'],
    ]);
    if (!other) throw new Error('not changed');
    const unused = after(texted.photo, other);
    expect(documentAssets(unused)).toEqual([]);
    const removed = removeFontFile(unused, 'face');
    expect(removed && fontFilesOf(after(unused, removed))).toEqual([]);
    expect(removeFontFile(unused, 'none')).toBeNull();
  });

  test('travel with the document, and older documents have none', () => {
    const added = addFontFile(EMPTY, FACE);
    if (!added) throw new Error('not added');
    const held = after(EMPTY, added);
    const kept = JSON.parse(JSON.stringify(savedDocument(held)));
    expect(readDocument(kept).library?.fonts).toEqual(fontFilesOf(held));
    expect(readDocument({ ...kept, version: 8 }).library?.fonts).toHaveLength(
      1,
    );
  });
});
