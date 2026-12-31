import { describe, expect, test } from 'vitest';

import {
  addFontFile,
  addSwatch,
  applySwatch,
  type DocumentLibrary,
  defineGraphicStyle,
  defineTextStyle,
  documentAssets,
  fontFileValue,
  libraryAssets,
  libraryEntries,
  libraryPart,
  readLibrary,
  removeFromLibrary,
  saveToLibrary,
  takeFromLibrary,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

/** A photo with a swatch, a character style and a graphic style. */
function stocked() {
  const shaped = layered(EMPTY, 'layer:shape', {
    values: { fill: '#336699', stroke: '#000000' },
  });
  const red = addSwatch(shaped.photo, { name: 'Brand red', color: '#ff0000' });
  if (!red) throw new Error('no swatch');
  let photo = after(shaped.photo, red);
  const big = defineTextStyle(photo, 'character', {
    name: 'Big',
    style: { scale: 200 },
  });
  if (!big) throw new Error('no style');
  photo = after(photo, big);
  const look = defineGraphicStyle(photo, { from: shaped.id, name: 'Blue box' });
  if (!look) throw new Error('no graphic style');
  photo = after(photo, look);
  return { photo, swatch: red.result, style: big.result, look: look.result };
}

describe('a library shared between photos', () => {
  test('saves part of a photo’s library, and saving it again by name updates it', () => {
    const { photo, swatch, look } = stocked();
    const part = libraryPart(photo.library ?? {}, [swatch, look]);
    expect(part.swatches?.map((each) => each.name)).toEqual(['Brand red']);
    expect(part.graphicStyles?.map((each) => each.name)).toEqual(['Blue box']);
    expect(part.characterStyles).toBeUndefined();

    const saved = saveToLibrary({}, part);
    if (!saved) throw new Error('nothing saved');
    expect(saved.ids).toHaveLength(2);
    // Its own ids, not the photo's.
    expect(saved.ids).not.toContain(swatch);
    // The same again changes nothing.
    expect(saveToLibrary(saved.library, part)).toBeNull();

    const redder: DocumentLibrary = {
      swatches: [
        { id: 'x', name: 'Brand red', color: '#ee0000', global: false },
      ],
    };
    const again = saveToLibrary(saved.library, redder);
    expect(again?.library.swatches).toEqual([
      {
        id: saved.library.swatches?.[0].id,
        name: 'Brand red',
        color: '#ee0000',
        global: false,
      },
    ]);
    expect(again?.ids).toEqual([saved.library.swatches?.[0].id]);
  });

  test('is read like a document’s library, and loses items by id', () => {
    const { photo } = stocked();
    const saved = saveToLibrary({}, photo.library ?? {});
    if (!saved) throw new Error('nothing saved');
    const kept = JSON.parse(JSON.stringify(saved.library));
    kept.swatches.push({ id: 'broken' });
    expect(readLibrary(kept)).toEqual(saved.library);
    expect(readLibrary('nonsense')).toEqual({});

    const style = saved.library.characterStyles?.[0].id as string;
    const less = removeFromLibrary(saved.library, [style]);
    expect(less?.characterStyles).toBeUndefined();
    expect(less?.swatches).toHaveLength(1);
    expect(removeFromLibrary(saved.library, ['nothing'])).toBeNull();
  });

  test('puts its items into another photo under new ids, once', () => {
    const { photo } = stocked();
    const saved = saveToLibrary({}, photo.library ?? {});
    if (!saved) throw new Error('nothing saved');
    const other = layered(EMPTY, 'layer:shape', {
      values: { fill: '#000000' },
    });

    const used = takeFromLibrary(other.photo, saved.library);
    if (!used) throw new Error('nothing used');
    expect(used.result).toHaveLength(3);
    const into = after(other.photo, used);
    expect(into.library?.swatches?.[0]).toMatchObject({
      name: 'Brand red',
      color: '#ff0000',
    });
    expect(into.library?.characterStyles?.[0].name).toBe('Big');
    expect(into.library?.graphicStyles?.[0].name).toBe('Blue box');
    expect(used.result).not.toContain(saved.ids[0]);

    // Used, a swatch works in that photo as its own.
    const id = into.library?.swatches?.[0].id as string;
    const applied = applySwatch(into, [other.id], id);
    const done = after(into, applied ?? null);
    expect(done.steps.find((step) => step.id === other.id)?.values.fill).toBe(
      '#ff0000',
    );

    // The photo has them all: nothing more.
    expect(takeFromLibrary(into, saved.library)).toBeNull();
  });
});

describe('the files a shared library’s styles name (RT-159)', () => {
  /** A graphic style repeating a picture, a character style in a font file. */
  function withFiles() {
    const shaped = layered(EMPTY, 'layer:shape', {
      values: {
        fillStyle: 'pattern',
        fillPattern: 'image',
        fillPatternImage: 'picture-1',
      },
    });
    const font = addFontFile(shaped.photo, {
      id: 'font-1',
      name: 'Brand Sans',
      family: 'Brand Sans',
      style: 'Regular',
    });
    let photo = after(shaped.photo, font);
    const look = defineGraphicStyle(photo, { from: shaped.id, name: 'Tiles' });
    photo = after(photo, look);
    const type = defineTextStyle(photo, 'character', {
      name: 'Brand',
      style: { font: fontFileValue('font-1') },
    });
    photo = after(photo, type);
    return photo;
  }

  test('lists each item with the assets it names', () => {
    const photo = withFiles();
    expect(libraryAssets(photo.library ?? {}).sort()).toEqual([
      'font-1',
      'picture-1',
    ]);
    expect(
      libraryEntries(libraryPart(photo.library ?? {})).map(
        ({ kind, name, assets }) => ({ kind, name, assets }),
      ),
    ).toEqual([
      { kind: 'characterStyles', name: 'Brand', assets: ['font-1'] },
      { kind: 'graphicStyles', name: 'Tiles', assets: ['picture-1'] },
    ]);
  });

  test('taking brings the files along, and the photo holds the font', () => {
    const photo = withFiles();
    const saved = saveToLibrary({}, libraryPart(photo.library ?? {}));
    if (!saved) throw new Error('nothing saved');
    const picture = new Blob(['png'], { type: 'image/png' });
    const fontBytes = new Blob(['otf'], { type: 'font/otf' });
    const used = takeFromLibrary(EMPTY, saved.library, {
      assets: { 'picture-1': picture, 'font-1': fontBytes, other: picture },
      fonts: photo.library?.fonts,
    });
    if (!used) throw new Error('nothing used');
    // Only what the items name.
    expect(used.assets).toEqual({ 'picture-1': picture, 'font-1': fontBytes });
    const into = after(EMPTY, used);
    expect(into.library?.fonts).toEqual(photo.library?.fonts);
    expect(into.library?.graphicStyles?.[0].style.fillPatternImage).toBe(
      'picture-1',
    );
    expect(documentAssets(into).sort()).toEqual(['font-1', 'picture-1']);

    // A swatch alone brings nothing.
    const plain = takeFromLibrary(
      EMPTY,
      { swatches: [{ id: 's', name: 'Red', color: '#ff0000', global: false }] },
      { assets: { 'picture-1': picture } },
    );
    expect(plain?.assets).toBeUndefined();
  });
});
