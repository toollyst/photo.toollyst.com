import type { AreaUses, UseOn } from '@photo/doc';
import { registerLocale, translatorFor } from '@photo/editor/i18n';
import { describe, expect, test } from 'vitest';

import { linesOf, wholeLine } from '../src/features/area-work/lib/line';

/*
 * The one line that says what the uses of a selection are on: each row of
 * the plan's table (docs/build/items/S-23.md), shorter and shorter to fit.
 */

const t = translatorFor('en');
const photo: UseOn = { on: 'photo', name: null, index: 0 };
const layer = (name: string): UseOn => ({ on: 'layer', name, index: 1 });
const shown = (name: string): UseOn => ({ on: 'shown', name, index: 1 });
const uses = (
  erase: UseOn,
  adjust: UseOn,
  background: UseOn,
  fill = erase,
): AreaUses => ({ layer: null, erase, adjust, background, fill });
const said = (all: AreaUses) => wholeLine(all, 'model', t);

describe('what the line says', () => {
  test('nothing selected of the layers, or nothing the selection is on: the photo', () => {
    expect(said(uses(photo, photo, photo))).toBe(
      'Photo · what is erased is filled by the model',
    );
    expect(wholeLine(uses(photo, photo, photo), 'texture', t)).toBe(
      'Photo · what is erased is filled from around',
    );
  });

  test('a picture, or a layer aimed at', () => {
    expect(said(uses(layer('Logo'), shown('Logo'), layer('Logo')))).toBe(
      '‘Logo’ · erasing hides, adjusting reaches below',
    );
    expect(said(uses(layer('Logo'), shown('Board'), layer('Logo')))).toBe(
      '‘Logo’ · erasing hides, adjusting: ‘Board’ and below',
    );
  });

  test('a text, a shape, paint: only erasing is on it', () => {
    expect(said(uses(layer('Title'), photo, photo))).toBe(
      'Erasing: ‘Title’; adjusting, background: photo',
    );
  });

  test('a fill: adjusting reaches below, the background is the photo’s', () => {
    expect(said(uses(layer('Color'), shown('Color'), photo))).toBe(
      'Erasing: ‘Color’; adjusting reaches below; background: photo',
    );
  });

  test('an adjustment over what is laid', () => {
    expect(said(uses(photo, shown('Curves'), photo))).toBe(
      'Erasing, background: photo; adjusting: ‘Curves’ and below',
    );
  });

  test('a fill made over what is laid', () => {
    expect(said(uses(shown('Fill'), shown('Fill'), photo))).toBe(
      'Erasing, adjusting: ‘Fill’ and below; background: photo',
    );
  });

  test('with no photo under the layers it names none', () => {
    const none: UseOn = { ...photo, held: 'blank' };
    expect(said(uses(none, photo, none))).toBe(
      'Select a layer to erase from it',
    );
    for (const all of [
      uses(none, shown('Logo'), none),
      uses(layer('Title'), shown('Logo'), none),
      uses(layer('Color'), shown('Color'), none),
      uses(shown('Fill'), shown('Fill'), none),
    ]) {
      for (const line of linesOf(all, 'model', t)) {
        expect(line.toLowerCase()).not.toContain('photo');
      }
    }
  });
});

test('long names are shortened before anything is left out, short ones after, and the last is short whatever they are', () => {
  const long = 'A very long name of a layer that a person gave it.psd';
  const lines = linesOf(
    uses(layer(long), shown(`${long} board`), photo),
    'model',
    t,
  );
  expect(lines[0]).toContain(long);
  expect(lines.at(-1)?.length).toBeLessThan(50);
  // All of it is said as long as that fits with a shorter name.
  const without = lines.findIndex((line) => !line.includes('background'));
  expect(lines.slice(0, without).every((l) => l.includes('background'))).toBe(
    true,
  );
  expect(lines[without - 1]).toContain('…');
  expect(new Set(lines).size).toBe(lines.length);

  const short = linesOf(
    uses(layer('Rectangle'), shown('Rectangle'), layer('Rectangle')),
    'model',
    t,
  );
  expect(short.slice(0, 2)).toEqual([
    '‘Rectangle’ · erasing hides, adjusting reaches below',
    '‘Rectangle’, adjusting reaches below',
  ]);
});

test('a layer’s own name is said in the language, a person’s as it is', () => {
  registerLocale('ko', {
    Text: '텍스트',
    'Erasing: ‘{name}’; adjusting, background: photo':
      '지우기는 ‘{name}’, 보정·배경은 사진',
  });
  expect(
    wholeLine(uses(layer('Text'), photo, photo), 'model', translatorFor('ko')),
  ).toBe('지우기는 ‘텍스트’, 보정·배경은 사진');
});
