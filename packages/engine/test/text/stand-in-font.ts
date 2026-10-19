import { Font, Glyph, Path, parse } from 'opentype.js';

import type { OutlineFont } from '../../src/layers/text/outline';

/*
 * A font made in code, for tests: every letter given is a box 100 units in
 * from each side of its advance and 700 tall on the baseline, so where the
 * outlines land is easy to work out. Written out and read back the way a
 * file from the CDN is.
 */

const box = (char: string, advance: number) => {
  const path = new Path();
  path.moveTo(100, 0);
  path.lineTo(advance - 100, 0);
  path.lineTo(advance - 100, 700);
  path.lineTo(100, 700);
  path.close();
  return new Glyph({
    name: `u${char.codePointAt(0)}`,
    unicode: char.codePointAt(0),
    advanceWidth: advance,
    path,
  });
};

/**
 * Letters and their advances, in units of a 1000-unit em; `setup` adds
 * OpenType features (by glyph index) before it is written out.
 */
export function standInFont(
  letters: Record<string, number>,
  setup?: (font: Font, index: (char: string) => number) => void,
): OutlineFont {
  const font = new Font({
    familyName: 'Stand In',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: '.notdef', advanceWidth: 500, path: new Path() }),
      new Glyph({
        name: 'space',
        unicode: 32,
        advanceWidth: 250,
        path: new Path(),
      }),
      ...Object.entries(letters).map(([char, advance]) => box(char, advance)),
    ],
  });
  setup?.(font, (char) => font.charToGlyphIndex(char));
  return parse(font.toArrayBuffer()) as unknown as OutlineFont;
}
