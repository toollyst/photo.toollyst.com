import { describe, expect, it } from 'vitest';

import { readHyphenation } from '../../src/core/text/hyphenate';
import { runStyle } from '../../src/core/text/text-runs';
import {
  layoutRich,
  type RichLayout,
  richText,
  styleMeasures,
} from '../../src/layers/text/rich';

/*
 * Photoshop's and Illustrator's No Break: words in such a range stay on
 * one line. Every letter and space is 10 px wide at 20 px text.
 */

const PX = 20;
const measure = (px: number) => ({
  measureText: (text: string) => ({
    width: (Array.from(text).length * px) / 2,
  }),
});

function lines(
  more: Record<string, unknown>,
  wrap: number,
  hyphenate = false,
): string[] {
  const values = {
    text: '',
    font: 'sans',
    weight: 400,
    size: 10,
    color: '#000000',
    align: 'left',
    lineHeight: 1.2,
    letterSpacing: 0,
    ...(hyphenate ? { hyphenate: true, hyphenMinWord: 2 } : {}),
    ...more,
  };
  const rich = richText(values);
  if (!rich) throw new Error('no text');
  const layout: RichLayout = layoutRich(
    rich,
    values,
    PX,
    styleMeasures(rich, values, PX, measure),
    wrap,
    'left',
    (_style, size) => size * 0.8,
    // The TeXbook's patterns for "hyphenation": hy-phen-ation.
    readHyphenation('hy3ph he2n hena4 hen5at 1na n2at 1tio 2io o2n'),
  );
  return layout.lines.map((line) =>
    line.pieces.map((piece) => piece.text).join(''),
  );
}

describe('no break', () => {
  it('keeps a run’s words on one line: no word left alone at a paragraph’s end', () => {
    const text = 'go under the lamp.';
    expect(lines({ text }, 130)).toEqual(['go under the', 'lamp.']);
    const runs = [{ start: 9, end: 18, noBreak: true }];
    expect(lines({ text, runs }, 130)).toEqual(['go under', 'the lamp.']);
  });

  it('breaks no word of the run with a hyphen', () => {
    const text = 'an hyphenation';
    expect(lines({ text }, 110, true)[0]).toMatch(/-$/);
    const runs = [{ start: 3, end: 14, noBreak: true }];
    expect(lines({ text, runs }, 110, true)).toEqual(['an', 'hyphenation']);
  });

  it('is a character setting a run keeps', () => {
    expect(runStyle({ noBreak: true })).toEqual({ noBreak: true });
    expect(runStyle({ noBreak: 'yes' })).toEqual({});
  });
});
