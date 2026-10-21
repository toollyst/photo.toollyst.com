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
  setFontVariations,
  setInstalledFont,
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

describe('installed fonts', () => {
  test('a text keeps an installed font by its name, and no asset of it', () => {
    const made = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } });
    const set = setInstalledFont(made.photo, made.id, 'Avenir-Book');
    if (!set) throw new Error('not set');
    expect(set.label).toBe('Font');
    const photo = after(made.photo, set);
    const text = photo.steps.find((each) => each.id === made.id);
    expect(text?.values.font).toBe('l:Avenir-Book');
    expect(documentAssets(photo)).toEqual([]);
    expect(setInstalledFont(photo, made.id, 'Avenir-Book')).toBeNull();
    // Only text takes a font.
    const shape = layered(photo, 'layer:shape', {});
    expect(setInstalledFont(shape.photo, shape.id, 'Avenir-Book')).toBeNull();
  });
});

describe('variable fonts', () => {
  test('sets and takes off a text’s axes, on the layer or on some letters', () => {
    const made = layered(EMPTY, 'layer:text', {
      values: { text: 'Sale', font: 'l:Inter-Variable' },
    });
    const set = setFontVariations(made.photo, made.id, { wght: 650, wdth: 80 });
    if (!set) throw new Error('not set');
    expect(set.label).toBe('Variable font');
    const photo = after(made.photo, set);
    const text = () => photo.steps.find((each) => each.id === made.id);
    expect(text()?.values.variations).toBe('"wght" 650, "wdth" 80');
    // The same again changes nothing.
    expect(setFontVariations(photo, made.id, { wght: 650 })).toBeNull();

    const off = setFontVariations(photo, made.id, { wdth: null });
    if (!off) throw new Error('not taken off');
    expect(
      after(photo, off).steps.find((each) => each.id === made.id)?.values
        .variations,
    ).toBe('"wght" 650');

    // On the first two letters: their own axes, from the layer's.
    const range = setFontVariations(photo, made.id, { wght: 900 }, [
      { start: 0, end: 2 },
    ]);
    if (!range) throw new Error('not on the range');
    const ranged = after(photo, range).steps.find(
      (each) => each.id === made.id,
    );
    expect(ranged?.values.variations).toBe('"wght" 650, "wdth" 80');
    expect(ranged?.values.runs).toEqual([
      { start: 0, end: 2, variations: '"wght" 900, "wdth" 80' },
    ]);
  });

  test('only on text', () => {
    const made = layered(EMPTY, 'layer:shape');
    expect(setFontVariations(made.photo, made.id, { wght: 700 })).toBeNull();
  });
});
