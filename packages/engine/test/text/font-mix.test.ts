import { describe, expect, test } from 'vitest';

import {
  fontMixText,
  mixFonts,
  mixParts,
  parseFontMix,
  replaceInMix,
  spelledRuns,
} from '../../src/core/text/font-mix';
import { normalizeRuns } from '../../src/core/text/text-runs';
import type { LayerData } from '../../src/core/types';
import { assetRefs } from '../../src/layers/refs';
import { fontsOf, richText } from '../../src/layers/text/rich';

const MIX = 'latin "L"; digits "D"; hanja "H"; kana "K"; wide "W"';

/** Each letter's font, a letter each; "." for the text's own. */
const fonts = (text: string, mix = MIX) =>
  mixParts(Array.from(text), () => parseFontMix(mix))
    .map((part) => part?.font ?? '.')
    .join('');

describe('what a mix says', () => {
  test('is read and written the same', () => {
    const text =
      'latin "g:Open Sans" weight 600 size 105.5 rise -2 width 98; digits "l:A-B"';
    expect(fontMixText(parseFontMix(text))).toBe(text);
    expect(mixFonts(text)).toEqual(['g:Open Sans', 'l:A-B']);
  });

  test('leaves out what isn’t one of it, and what is as it is anyway', () => {
    expect(
      fontMixText(
        parseFontMix('latin "L" size 100 rise 0 what 3; odd "X"; digits D'),
      ),
    ).toBe('latin "L"');
    expect(parseFontMix(7)).toEqual({});
  });

  test('has one font changed for another', () => {
    expect(replaceInMix('latin "A" size 90; digits "B"', 'A', 'C')).toBe(
      'latin "C" size 90; digits "B"',
    );
  });
});

describe('each letter’s part', () => {
  test('goes by its kind', () => {
    expect(fonts('한글ABc12漢字かなカナ。「')).toBe('..LLLDDHHKKKKWW');
    expect(fonts('αЖé한')).toBe('LLL.');
  });

  test('numbers are as the Latin, unless said', () => {
    expect(fonts('가3b', 'latin "L"')).toBe('.LL');
  });

  test('marks go with the letter they belong to', () => {
    expect(fonts('Hello, 안녕.')).toBe('LLLLLL....');
    expect(fonts('한글(ABC)은')).toBe('..LLLLL.');
    expect(fonts('ABC(한글)!')).toBe('LLL.....');
    expect(fonts('값은 $30%')).toBe('...DDDD');
    expect(fonts('"ABC"')).toBe('LLLLL');
    expect(fonts('...한')).toBe('....');
  });

  test('a pair of marks is as what is in it, both alike', () => {
    expect(fonts('AB (3월 1일)')).toBe('LL..D..D..');
    expect(fonts('한 (AB) 글')).toBe('..LLLL..');
    expect(fonts('A “한 “B” 글” C')).toBe('L....LLL....L');
    expect(fonts('한 "A 1" 글')).toBe('..LL.DL..');
    // One never closed goes with the letter after it.
    expect(fonts('(A\n한)')).toBe('LL...');
  });

  test('marks are in their own font when it is said', () => {
    expect(fonts('A, 한.', 'latin "L"; marks "M"')).toBe('LM..M');
  });

  test('a space is as both its sides', () => {
    expect(fonts('ab cd 한 글')).toBe('LLLLL....');
    expect(fonts('a 1', 'latin "L"; digits "D"')).toBe('L.D');
  });

  test('accents, and what makes a picture one, stay with their letter; a picture is the text’s own', () => {
    expect(fonts('e\u0301한')).toBe('LL.');
    expect(fonts('A👍🏽B')).toBe('L..L');
  });

  test('nothing is read across lines', () => {
    expect(fonts('AB\n.한')).toBe('LL...');
  });
});

describe('a text set in it', () => {
  const props = {
    text: '한글 Aa1\nBb 글',
    font: 'g:Base',
    weight: 400,
    mix: 'latin "g:Latin" size 110 rise 3; digits "a:file"',
    runs: [{ start: 3, end: 4, color: '#ff0000' }],
  };

  test('asks for each font with its own letters', () => {
    const fonts = fontsOf(props).map(({ props: { font }, text }) => [
      font,
      Array.from(text).sort().join(''),
    ]);
    expect(fonts).toEqual([
      ['g:Base', '  글글한'],
      ['g:Latin', 'ABab'],
      ['a:file', '1'],
    ]);
  });

  test('has its letters at their size and height, colors kept', () => {
    const rich = richText(props);
    const [first] = rich?.paragraphs ?? [];
    const spans = first.spans.map(({ text, style }) => {
      const { scale, rise, color, props: own } = rich?.styles[style] ?? {};
      return [text, own?.font, scale, rise, color];
    });
    expect(spans[1]).toEqual([
      'A',
      'g:Latin',
      expect.closeTo(1.1),
      expect.closeTo(0.03),
      '#ff0000',
    ]);
    expect(spans[2].slice(0, 2)).toEqual(['a', 'g:Latin']);
  });

  test('a photo holds the font files it names', () => {
    expect(
      assetRefs([
        { id: '1', kind: 'text', props } as unknown as LayerData,
        {
          id: '2',
          kind: 'text',
          props: {
            ...props,
            mix: '',
            runs: [{ start: 0, end: 1, mix: 'latin "a:other"' }],
          },
        } as unknown as LayerData,
      ]),
    ).toEqual(['file', 'other']);
  });

  test('a run keeps one that says none', () => {
    expect(normalizeRuns([{ start: 0, end: 2, mix: '' }])).toEqual([
      { start: 0, end: 2, mix: '' },
    ]);
  });
});

describe('spelled out as runs', () => {
  test('sizes, heights and widths are laid over what the letters have', () => {
    const runs = spelledRuns(
      '가AB',
      { mix: 'latin "L" weight 500 size 110 rise -2 width 90' },
      [{ start: 1, end: 2, scale: 200, color: '#ff0000' }],
    );
    expect(runs).toHaveLength(2);
    expect(runs[0]).toMatchObject({
      start: 1,
      end: 2,
      font: 'L',
      weight: 500,
      color: '#ff0000',
      horizontalScale: 90,
    });
    expect(runs[0].scale).toBeCloseTo(220);
    expect(runs[1].scale).toBeCloseTo(110);
    expect(runs[1].baselineShift).toBeCloseTo(-2 / 1.1);
    expect('mix' in runs[0]).toBe(false);
  });

  test('letters in a font of their own are in it alone', () => {
    const runs = spelledRuns('AB가', { mix: 'latin "L"' }, [
      { start: 1, end: 3, font: 'X' },
    ]);
    expect(runs.map(({ start, end, font }) => [start, end, font])).toEqual([
      [0, 1, 'L'],
      [1, 3, 'X'],
    ]);
  });

  test('letters with a mix of their own are set by that one, or by none', () => {
    const fontAt = (mix: string) =>
      spelledRuns('AB', { mix: 'latin "L"' }, [{ start: 1, end: 2, mix }]).map(
        ({ start, font }) => [start, font],
      );
    expect(fontAt('latin "M"')).toEqual([
      [0, 'L'],
      [1, 'M'],
    ]);
    expect(fontAt('')).toEqual([[0, 'L']]);
  });

  test('a text with no mix keeps its runs as they are', () => {
    const runs = [{ start: 0, end: 1, color: '#000' }];
    expect(spelledRuns('AB', {}, runs)).toBe(runs);
  });

  test('5,000 letters in a few milliseconds', () => {
    const text = '한글과 English 2026년, '.repeat(280);
    spelledRuns(text, { mix: MIX }, []);
    const from = performance.now();
    spelledRuns(text, { mix: MIX }, []);
    expect(performance.now() - from).toBeLessThan(60);
  });
});
