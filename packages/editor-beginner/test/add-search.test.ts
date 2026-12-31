import { plainText, type Translate } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { ADD_ITEMS, findItems, moveIn } from '../src/features/add-items';

/** A little of a language, as the screen would say it. */
const KO: Record<string, string> = {
  Curves: '커브',
  'curves, tone curve, contrast curve': '곡선, 톤 곡선, 대비 곡선',
  Shear: '기울이기 곡선',
  'Black & white': '흑백',
  Mosaic: '모자이크',
  'Stained glass': '스테인드 글라스',
  Glass: '유리',
  Pinch: '핀치',
  'Filter gallery': '필터 갤러리',
};
const ko: Translate = (text, vars) => plainText(KO[text] ?? text, vars);
const en: Translate = plainText;

const names = (typed: string, t = en) =>
  findItems(ADD_ITEMS, typed, t).map((item) => item.name);

describe('finding what to add', () => {
  test('in the screen’s language and in English, the best fit first', () => {
    expect(names('곡선', ko).slice(0, 2)).toEqual(['Curves', 'Shear']);
    expect(names('curves', ko)[0]).toBe('Curves');
    expect(names('흑백', ko)[0]).toBe('Black & white');
    expect(names('black & white', ko)[0]).toBe('Black & white');
  });

  test('by its layer’s own choices, after names and words', () => {
    expect(names('모자이크', ko)[0]).toBe('Mosaic');
    expect(names('mosaic')[0]).toBe('Mosaic');
    expect(names('crystallize')).toEqual(['Crystallize']);
    // A layer of one tile is still found by what it can do.
    expect(names('relative')).toEqual(['Selective color']);
    expect(names('gaussian')[0]).toBe('Gaussian blur');
  });

  test('a blur, by what photographers call it', () => {
    // The Korean set says each its own way: apps/web/test-e2e/photo/blur-add.spec.ts.
    for (const typed of [
      'depth of field',
      'bokeh',
      'out of focus',
      'portrait',
    ]) {
      expect(names(typed)[0], typed).toBe('Blur by depth');
    }
    expect(names('bokeh')).toContain('Lens blur');
    for (const typed of ['tilt', 'tilt shift', 'miniature']) {
      expect(names(typed)[0], typed).toBe('Tilt-shift');
    }
    expect(names('radial blur')).toEqual(
      expect.arrayContaining(['Spin blur', 'Zoom blur']),
    );
  });

  test('all a layer does, by its name', () => {
    const gallery = names('Filter gallery');
    expect(gallery).toHaveLength(47);
    expect(gallery).toEqual(
      expect.arrayContaining(['Watercolor', 'Stained glass', 'Glass']),
    );
    expect(names('필터 갤러리', ko)).toHaveLength(47);
    // By what its settings call it, too.
    expect(names('left onto right')).toContain('Left mirror');
  });

  test('typed with its spaces or without', () => {
    for (const typed of [
      '스테인드글라스',
      '스테인드 글라스',
      '글라스 스테인드',
    ]) {
      expect(names(typed, ko)[0], typed).toBe('Stained glass');
    }
    expect(names('stainedglass')[0]).toBe('Stained glass');
    expect(names('stained glass')[0]).toBe('Stained glass');
    expect(names('핀치', ko)[0]).toBe('Pinch');
    expect(names('pinch')[0]).toBe('Pinch');
  });

  test('its own name before another’s word for it', () => {
    // Hue & saturation is found by "colorize" too, and is before it in the sheet.
    expect(names('colorize')[0]).toBe('Colorize');
    expect(names('colorize')).toContain('Hue & saturation');
    for (const typed of ['size', 'upscale', 'print']) {
      expect(names(typed)[0], typed).toBe('Image size');
    }
  });

  test('every word typed must be there, in any case and any order', () => {
    expect(names('BLUR')[0]).toBe('Blur by depth');
    expect(names('white black')).toContain('Black & white');
    expect(names('black zebra')).toEqual([]);
    expect(names('  blur  ')).toEqual(names('blur'));
    // Typed as separate letters (NFD), as some keyboards give.
    expect(names('곡선'.normalize('NFD'), ko)[0]).toBe('Curves');
  });

  test('never what another screen adds', () => {
    expect(names('matting')).not.toContain('Matting');
    expect(names('repeat')).not.toContain('Repeat');
  });
});

describe('the arrow keys in the results', () => {
  test('a tile sideways, a row up or down, and stay at the ends', () => {
    // Ten tiles, four across: 4, 4, 2.
    const go = (key: string, from: number) => moveIn(key, from, 10, 4);
    expect(go('ArrowRight', 0)).toBe(1);
    expect(go('ArrowRight', 9)).toBe(9);
    expect(go('ArrowLeft', 0)).toBe(0);
    expect(go('ArrowLeft', 4)).toBe(3);
    expect(go('ArrowDown', 1)).toBe(5);
    expect(go('ArrowDown', 7)).toBe(9);
    expect(go('ArrowDown', 8)).toBe(8);
    expect(go('ArrowUp', 5)).toBe(1);
    expect(go('ArrowUp', 2)).toBe(2);
  });
});
