import { describe, expect, test } from 'vitest';

import {
  addHarmony,
  addSwatch,
  addSwatches,
  applySwatch,
  applySwatchToText,
  applyTextStyle,
  changeSwatch,
  defineTextStyle,
  editStepProps,
  type PhotoDocument,
  readDocument,
  removeSwatch,
  removeTextStyle,
  savedDocument,
  styleText,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);
const runsOf = (photo: PhotoDocument, id: string) =>
  stepOf(photo, id)?.values.runs;

/** A photo with a red swatch (`global` or not), a shape and a text. */
function swatched(global: boolean) {
  const shaped = layered(EMPTY, 'layer:shape', { values: { fill: '#000000' } });
  const texted = layered(shaped.photo, 'layer:text', {
    values: { text: 'Big sale today' },
  });
  const made = addSwatch(texted.photo, {
    name: 'Brand red',
    color: '#ff0000',
    global,
  });
  if (!made) throw new Error('no swatch');
  return {
    photo: after(texted.photo, made),
    swatch: made.result,
    shape: shaped.id,
    text: texted.id,
  };
}

describe('swatches', () => {
  test('a global swatch’s new color reaches the layers and letters that follow it', () => {
    const { photo, swatch, shape, text } = swatched(true);
    expect(photo.library?.swatches).toEqual([
      { id: swatch, name: 'Brand red', color: '#ff0000', global: true },
    ]);
    const applied = after(photo, applySwatch(photo, [shape], swatch));
    expect(stepOf(applied, shape)?.values.fill).toBe('#ff0000');
    expect(stepOf(applied, shape)?.links).toEqual({ fill: swatch });
    const lettered = after(
      applied,
      applySwatchToText(applied, text, [{ start: 4, end: 8 }], swatch),
    );
    expect(runsOf(lettered, text)).toEqual([
      { start: 4, end: 8, color: '#ff0000', swatch },
    ]);

    const recolored = after(
      lettered,
      changeSwatch(lettered, swatch, { color: '#0000ff' }),
    );
    expect(stepOf(recolored, shape)?.values.fill).toBe('#0000ff');
    expect(runsOf(recolored, text)).toEqual([
      { start: 4, end: 8, color: '#0000ff', swatch },
    ]);
    // Renamed only: nothing on the layers changes.
    const renamed = after(
      recolored,
      changeSwatch(recolored, swatch, { name: 'Brand' }),
    );
    expect(renamed.steps).toEqual(recolored.steps);
    expect(changeSwatch(renamed, swatch, { name: 'Brand' })).toBe(null);
  });

  test('a color changed by hand since no longer follows', () => {
    const { photo, swatch, shape, text } = swatched(true);
    let now = after(photo, applySwatch(photo, [shape], swatch));
    now = after(now, applySwatchToText(now, text, [], swatch));
    now = after(now, editStepProps(now, shape, [['layer.fill', '#00ff00']]));
    // Letters set by hand drop their link at once.
    now = after(
      now,
      styleText(now, text, [{ start: 0, end: 3 }], { color: '#123456' }),
    );
    const recolored = after(
      now,
      changeSwatch(now, swatch, { color: '#0000ff' }),
    );
    expect(stepOf(recolored, shape)?.values.fill).toBe('#00ff00');
    expect(stepOf(recolored, shape)?.links).toBeUndefined();
    expect(runsOf(recolored, text)).toEqual([
      { start: 0, end: 3, color: '#123456' },
      { start: 3, end: 14, color: '#0000ff', swatch },
    ]);
  });

  test('a swatch that is not global sets the color once; removing one keeps the colors', () => {
    const plain = swatched(false);
    const applied = after(
      plain.photo,
      applySwatch(plain.photo, [plain.shape], plain.swatch),
    );
    expect(stepOf(applied, plain.shape)?.values.fill).toBe('#ff0000');
    expect(stepOf(applied, plain.shape)?.links).toBeUndefined();
    const changed = after(
      applied,
      changeSwatch(applied, plain.swatch, { color: '#0000ff' }),
    );
    expect(stepOf(changed, plain.shape)?.values.fill).toBe('#ff0000');

    const { photo, swatch, shape } = swatched(true);
    const linked = after(photo, applySwatch(photo, [shape], swatch));
    const removed = after(linked, removeSwatch(linked, swatch));
    expect(removed.library).toBeUndefined();
    expect(stepOf(removed, shape)?.values.fill).toBe('#ff0000');
    expect(stepOf(removed, shape)?.links).toBeUndefined();
    // Made not global: what followed lets go.
    const loose = after(
      linked,
      changeSwatch(linked, swatch, { global: false }),
    );
    expect(stepOf(loose, shape)?.links).toBeUndefined();
  });

  test('only on layers with a color', () => {
    const { photo, swatch } = swatched(true);
    const adjusted = layered(photo, 'layer:adjust');
    expect(applySwatch(adjusted.photo, [adjusted.id], swatch)).toBe(null);
    expect(applySwatch(photo, ['nope'], swatch)).toBe(null);
    expect(applySwatch(photo, [], 'nope')).toBe(null);
  });
});

describe('named text styles', () => {
  const texted = layered(EMPTY, 'layer:text', {
    values: { text: 'Title\nBody text here' },
  });
  const made = defineTextStyle(texted.photo, 'character', {
    name: 'Accent',
    style: { color: '#ff0000', weight: 700, align: 'right' },
  });
  if (!made) throw new Error('no style');
  const photo = after(texted.photo, made);
  const id = made.result;
  const text = texted.id;

  test('a character style keeps only character settings', () => {
    expect(photo.library?.characterStyles).toEqual([
      { id, name: 'Accent', style: { color: '#ff0000', weight: 700 } },
    ]);
  });

  test('redefined, its letters change, settings set by hand there stay', () => {
    let now = after(
      photo,
      applyTextStyle(photo, text, 'character', id, {
        ranges: [{ start: 0, end: 5 }],
      }),
    );
    expect(runsOf(now, text)).toEqual([
      { start: 0, end: 5, color: '#ff0000', weight: 700, characterStyle: id },
    ]);
    // An override on two letters.
    now = after(
      now,
      styleText(now, text, [{ start: 0, end: 2 }], { weight: 400 }),
    );
    const redefined = after(
      now,
      defineTextStyle(now, 'character', {
        id,
        style: { color: '#0000ff', weight: 900 },
      }),
    );
    expect(runsOf(redefined, text)).toEqual([
      { start: 0, end: 2, color: '#0000ff', weight: 400, characterStyle: id },
      { start: 2, end: 5, color: '#0000ff', weight: 900, characterStyle: id },
    ]);
    // Clear Override: the style's settings, the rest the layer's.
    const cleared = after(
      redefined,
      applyTextStyle(
        redefined,
        text,
        'character',
        id,
        { ranges: [{ start: 0, end: 5 }] },
        true,
      ),
    );
    expect(runsOf(cleared, text)).toEqual([
      { start: 0, end: 5, color: '#0000ff', weight: 900, characterStyle: id },
    ]);
    // Removed: the letters keep the look, following nothing.
    const removed = after(cleared, removeTextStyle(cleared, 'character', id));
    expect(removed.library).toBeUndefined();
    expect(runsOf(removed, text)).toEqual([
      { start: 0, end: 5, color: '#0000ff', weight: 900 },
    ]);
  });

  test('a paragraph style on a paragraph, its character formats too, as Photoshop’s', () => {
    const para = defineTextStyle(photo, 'paragraph', {
      name: 'Body',
      style: { align: 'justify', spaceBefore: 50, color: '#00ff00' },
    });
    if (!para) throw new Error('no style');
    const styled = after(photo, para);
    const applied = after(
      styled,
      applyTextStyle(styled, text, 'paragraph', para.result, {
        paragraphs: [1],
      }),
    );
    expect(runsOf(applied, text)).toEqual([
      {
        start: 6,
        end: 20,
        align: 'justify',
        spaceBefore: 50,
        color: '#00ff00',
        paragraphStyle: para.result,
      },
    ]);
  });

  test('a paragraph style on every paragraph sets every letter', () => {
    const para = defineTextStyle(photo, 'paragraph', {
      name: 'Body',
      style: { spaceAfter: 55, color: '#392c1d' },
    });
    if (!para) throw new Error('no style');
    const styled = after(photo, para);
    const applied = after(
      styled,
      applyTextStyle(styled, text, 'paragraph', para.result, {}),
    );
    expect(runsOf(applied, text)).toEqual([
      {
        start: 0,
        end: 20,
        spaceAfter: 55,
        color: '#392c1d',
        paragraphStyle: para.result,
      },
    ]);
  });

  test('a character style on letters wins over its paragraph’s style, applied or redefined', () => {
    // "Body" in the accent (red, bold) first, then a green paragraph style on it.
    const accented = after(
      photo,
      applyTextStyle(photo, text, 'character', id, {
        ranges: [{ start: 6, end: 10 }],
      }),
    );
    const para = defineTextStyle(accented, 'paragraph', {
      name: 'Body',
      style: { color: '#00ff00', weight: 300, letterSpacing: 5 },
    });
    if (!para) throw new Error('no style');
    const styled = after(accented, para);
    const applied = after(
      styled,
      applyTextStyle(styled, text, 'paragraph', para.result, {
        paragraphs: [1],
      }),
    );
    const link = { paragraphStyle: para.result };
    expect(runsOf(applied, text)).toEqual([
      {
        start: 6,
        end: 10,
        color: '#ff0000',
        weight: 700,
        letterSpacing: 5,
        characterStyle: id,
        ...link,
      },
      {
        start: 10,
        end: 20,
        color: '#00ff00',
        weight: 300,
        letterSpacing: 5,
        ...link,
      },
    ]);
    const redefined = after(
      applied,
      defineTextStyle(applied, 'paragraph', {
        id: para.result,
        style: { color: '#0000ff', weight: 700, letterSpacing: 8 },
      }),
    );
    expect(runsOf(redefined, text)).toEqual([
      {
        start: 6,
        end: 10,
        color: '#ff0000',
        weight: 700,
        letterSpacing: 8,
        characterStyle: id,
        ...link,
      },
      {
        start: 10,
        end: 20,
        color: '#0000ff',
        weight: 700,
        letterSpacing: 8,
        ...link,
      },
    ]);
  });

  test('swatches and styles are kept with the document and read back', () => {
    const { photo: swatchedPhoto } = swatched(true);
    const both = {
      ...swatchedPhoto,
      library: { ...swatchedPhoto.library, ...photo.library },
    };
    const kept = JSON.parse(JSON.stringify(savedDocument(both)));
    kept.library.swatches.push({ id: 'x' }, { id: 'x', color: '#fff' });
    kept.library.characterStyles[0].style.nonsense = 1;
    const read = readDocument(kept);
    expect(read.library).toEqual({
      swatches: [
        ...(both.library.swatches ?? []),
        { id: 'x', name: '#fff', color: '#fff', global: false },
      ],
      characterStyles: photo.library?.characterStyles,
    });
    // A version 5 document, from before, reads as it was.
    expect(readDocument({ ...savedDocument(EMPTY), version: 5 })).toEqual(
      EMPTY,
    );
  });
});

describe('swatches from a file', () => {
  test('come in after those there, once, as one undo', () => {
    const one = after(
      EMPTY,
      addSwatch(EMPTY, { name: 'Red', color: '#ff0000' }),
    );
    const edit = addSwatches(one, [
      { name: 'Red', color: '#FF0000' },
      { name: 'Ink', color: '#112233', global: true },
      { name: '', color: '#00ff00' },
      { name: 'Bad', color: 'red' },
    ]);
    expect(edit?.label).toBe('Add swatches');
    const made = after(one, edit);
    expect(
      made.library?.swatches?.map((s) => [s.name, s.color, s.global]),
    ).toEqual([
      ['Red', '#ff0000', false],
      ['Ink', '#112233', true],
      ['#00ff00', '#00ff00', false],
    ]);
    expect(edit?.result).toHaveLength(2);
    expect(addSwatches(made, [{ name: 'Ink', color: '#112233' }])).toBeNull();
  });
});

describe('color groups (Illustrator’s Color Guide)', () => {
  test('a harmony adds five swatches in a group named for it, one undo', () => {
    const edit = addHarmony(EMPTY, '#FF0000', 'triad');
    expect(edit?.label).toBe('Add color group');
    const swatches = after(EMPTY, edit).library?.swatches ?? [];
    expect(swatches).toHaveLength(5);
    expect(swatches.map((swatch) => swatch.group)).toEqual(
      Array(5).fill('Triad #ff0000'),
    );
    expect(swatches[2]).toMatchObject({
      name: 'Triad #ff0000 3',
      color: '#ff0000',
      global: false,
    });
    expect(edit?.result).toEqual(swatches.map((swatch) => swatch.id));
    expect(addHarmony(EMPTY, 'red', 'triad')).toBeNull();
    expect(
      after(EMPTY, addHarmony(EMPTY, '#336699', 'shades', 'Navy')).library
        ?.swatches?.[0].group,
    ).toBe('Navy');
  });

  test('a swatch moves into a group or out of it; its group is kept', () => {
    const grouped = after(EMPTY, addHarmony(EMPTY, '#00aa00', 'analogous'));
    const [first] = grouped.library?.swatches ?? [];
    const out = after(grouped, changeSwatch(grouped, first.id, { group: '' }));
    expect(out.library?.swatches?.[0].group).toBeUndefined();
    const moved = after(out, changeSwatch(out, first.id, { group: 'Leaves' }));
    expect(moved.library?.swatches?.[0].group).toBe('Leaves');
    const read = readDocument(JSON.parse(JSON.stringify(savedDocument(moved))));
    expect(read.library?.swatches).toEqual(moved.library?.swatches);
  });
});
