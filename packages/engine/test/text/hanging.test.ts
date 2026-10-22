import { describe, expect, it } from 'vitest';

import {
  layoutRich,
  richText,
  styleMeasures,
} from '../../src/layers/text/rich';

/*
 * Photoshop's Roman Hanging Punctuation (Illustrator's Optical Margin
 * Alignment): quotes, commas, periods, hyphens, dashes, colons and
 * semicolons at a line's edge hang past its margin, so the letters line
 * up. Every letter and space is 10 px wide at 20 px text.
 */

const PX = 20;
const measure = (px: number) => ({
  measureText: (text: string) => ({
    width: (Array.from(text).length * px) / 2,
  }),
});

function laid(more: Record<string, unknown>, wrap = 60) {
  const values = {
    text: '"abcd, efgh."',
    font: 'sans',
    weight: 400,
    size: 10,
    color: '#000000',
    align: 'left',
    lineHeight: 1.2,
    letterSpacing: 0,
    ...more,
  };
  const rich = richText(values);
  if (!rich) throw new Error('no text');
  const layout = layoutRich(
    rich,
    values,
    PX,
    styleMeasures(rich, values, PX, measure),
    wrap,
    'left',
    (_style, size) => size * 0.8,
  );
  return {
    lines: layout.lines.map((line) =>
      line.pieces.map((piece) => piece.text).join(''),
    ),
    starts: layout.lines.map((line) => line.start),
    offset: layout.offset,
  };
}

describe('Roman hanging punctuation', () => {
  it('hangs an opening quote past the left margin, the letters lining up', () => {
    expect(laid({})).toEqual({
      lines: ['"abcd,', 'efgh."'],
      starts: [0, 0],
      offset: 0,
    });
    expect(laid({ hangPunctuation: true })).toMatchObject({
      starts: [0, 10],
      offset: -10,
    });
  });

  it('hangs a closing comma and quote past the right margin', () => {
    expect(laid({ align: 'right', hangPunctuation: true })).toMatchObject({
      starts: [0, 0],
      offset: 10,
    });
  });

  it('leaves text that is not wrapped as it is', () => {
    expect(laid({ hangPunctuation: true }, null as never)).toMatchObject({
      offset: 0,
    });
  });
});
