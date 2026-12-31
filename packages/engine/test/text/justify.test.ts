import { describe, expect, it } from 'vitest';

import { readHyphenation } from '../../src/core/text/hyphenate';
import {
  justifiedSpacing,
  layoutRich,
  type RichLayout,
  richText,
  styleMeasures,
} from '../../src/layers/text/rich';

/*
 * Photoshop's Justification and Hyphenation, as text is laid out: every
 * letter and space 10 px wide at 20 px text, lines 100 px long.
 */

const PX = 20;
const measure = (px: number) => ({
  measureText: (text: string) => ({
    width: (Array.from(text).length * px) / 2,
  }),
});

const props = (more: Record<string, unknown>) => ({
  text: '',
  font: 'sans',
  weight: 400,
  size: 10,
  color: '#000000',
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 0,
  ...more,
});

// The TeXbook's patterns for "hyphenation": hy-phen-ation.
const hyphenator = readHyphenation(
  'hy3ph he2n hena4 hen5at 1na n2at 1tio 2io o2n',
);

function lay(
  more: Record<string, unknown>,
  wrap = 100,
  breaks = hyphenator,
): RichLayout {
  const values = props(more);
  const rich = richText(values);
  if (!rich) throw new Error('no text');
  return layoutRich(
    rich,
    values,
    PX,
    styleMeasures(rich, values, PX, measure),
    wrap,
    'left',
    (_style, size) => size * 0.8,
    breaks,
  );
}

const lines = (layout: RichLayout) =>
  layout.lines.map((line) => line.pieces.map((piece) => piece.text).join(''));

describe('hyphenation', () => {
  it('breaks a word at the line’s end where its language allows', () => {
    // "go" and a space take 30 px: "hyphen-" fits the 90 left.
    const text = 'go hyphenation';
    expect(lines(lay({ text }, 120))).toEqual(['go', 'hyphenation']);
    const broken = lay({ text, hyphenate: true }, 120);
    expect(lines(broken)).toEqual(['go hyphen-', 'ation']);
    expect(broken.lines[0].pieces.at(-1)).toMatchObject({
      text: '-',
      hyphen: true,
    });
  });

  it('keeps to the letters before and after, and to the zone', () => {
    const text = 'go hyphenation';
    expect(
      lines(lay({ text, hyphenate: true, hyphenAfterFirst: 7 }, 120)),
    ).toEqual(['go', 'hyphenation']);
    // 90 px are left after "go ": a zone of 5 em (100 px) is more.
    expect(lines(lay({ text, hyphenate: true, hyphenZone: 500 }, 120))).toEqual(
      ['go', 'hyphenation'],
    );
    expect(lines(lay({ text, hyphenate: true, hyphenZone: 400 }, 120))).toEqual(
      ['go hyphen-', 'ation'],
    );
  });

  it('breaks a word wider than a line at its hyphenation points first', () => {
    const layout = lay({ text: 'hyphenation', hyphenate: true }, 80);
    expect(lines(layout)).toEqual(['hyphen-', 'ation']);
    expect(layout.broken).toBe(false);
  });

  it('stops after as many hyphenated lines in a row as allowed', () => {
    const text = 'hyphenation hyphenation hyphenation';
    // Each line ends "hy-" after the last "ation": "ation hy-" is 90 px.
    const any = lines(lay({ text, hyphenate: true, hyphenLimit: 0 }, 90));
    expect(any).toEqual([
      'hyphen-',
      'ation hy-',
      'phenation',
      'hyphen-',
      'ation',
    ]);
    const one = lines(lay({ text, hyphenate: true, hyphenLimit: 1 }, 90));
    expect(one).toEqual([
      'hyphen-',
      'ation',
      'hyphen-',
      'ation',
      'hyphen-',
      'ation',
    ]);
  });

  it('leaves words whole until its patterns are loaded', () => {
    expect(
      lines(
        lay({ text: 'go hyphenation', hyphenate: true }, 120, null as never),
      ),
    ).toEqual(['go', 'hyphenation']);
  });
});

describe('justification', () => {
  it('fits a word more on a justified line by closing the spaces to their least', () => {
    // Four 2-letter words: 80 px and three spaces of 10 px, 110 in all.
    const text = 'ab cd ef gh ij';
    expect(lines(lay({ text, align: 'justify' }, 105))[0]).toBe('ab cd ef gh');
    // The spaces close to 80%: 104 px, and the line is set at 105.
    const tight = lay({ text, align: 'justify' }, 105);
    expect(tight.lines[0].width).toBeCloseTo(105);
    // Left aligned, spaces stay as they are and "gh" goes to the next line.
    expect(lines(lay({ text }, 105))[0]).toBe('ab cd ef');
    // The least at 100%: no closer.
    expect(
      lines(lay({ text, align: 'justify', wordSpacingMin: 100 }, 105))[0],
    ).toBe('ab cd ef');
  });

  it('spreads words, then letters, then the letters’ width, as far as each may go', () => {
    const word = (text: string) => ({ text, style: 0 });
    const pieces = [word('abcd'), word(' '), word('efgh')];
    const measure = {
      blank: (piece: { text: string }) => !piece.text.trim(),
      measured: (piece: { text: string }) => piece.text.length * 10,
      letters: (piece: { text: string }) => piece.text.length * 10,
      glyphs: (piece: { text: string }) => piece.text.length * 10,
    };
    const paragraph = {
      word: [0.8, 1, 1.5] as [number, number, number],
      letter: [0, 0, 0.1] as [number, number, number],
      glyph: [1, 1, 1.05] as [number, number, number],
    };
    // 90 px measured: 5 more go to the space (it may grow 5).
    expect(justifiedSpacing(pieces, 95, paragraph, measure)).toEqual({
      word: 1.5,
      letter: 0,
      glyph: 1,
    });
    // 10 more: 5 to the space, 5 to the letters (80 px of letters' share).
    const spread = justifiedSpacing(pieces, 100, paragraph, measure);
    expect(spread.word).toBeCloseTo(1.5);
    expect(spread.letter).toBeCloseTo(5 / 80);
    // Past every most: the spaces take the rest.
    const past = justifiedSpacing(pieces, 130, paragraph, measure);
    expect(past.letter).toBeCloseTo(0.1);
    expect(past.glyph).toBeCloseTo(1.05);
    expect(past.word).toBeCloseTo(1.5 + (40 - 5 - 8 - 4) / 10);
  });

  it('sets letters apart and narrower where asked, on every line', () => {
    const layout = lay({
      text: 'ab',
      letterSpacingDesired: 50,
      glyphScalingDesired: 80,
    });
    const [piece] = layout.lines[0].pieces;
    // Each letter 8 px wide and 5 px apart.
    expect(piece).toMatchObject({ tracking: 5, squeeze: 0.8 });
    expect(piece.width).toBeCloseTo(2 * 8 + 2 * 5);
  });
});
