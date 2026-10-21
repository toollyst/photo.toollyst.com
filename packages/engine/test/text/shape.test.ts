import { describe, expect, it } from 'vitest';

import {
  isOutlineProblem,
  type OutlineFace,
  textOutline,
} from '../../src/layers/text/outline';
import {
  glyphAlternates,
  MADE_SMALL_CAPS,
  shapeText,
  type TextFeatures,
  textFeatures,
} from '../../src/layers/text/shape';
import { standInFont } from './stand-in-font';

/*
 * Letters past the alphabet stand for a font's other forms: a fi
 * ligature, a small capital a, an oldstyle one and an alternate a.
 */
const FI = '';
const SMALL_A = '';
const OLD_ONE = '';
const ALT_A = '';

const font = standInFont(
  {
    f: 300,
    i: 300,
    a: 500,
    b: 500,
    A: 600,
    B: 600,
    '1': 500,
    [FI]: 550,
    [SMALL_A]: 450,
    [OLD_ONE]: 400,
    [ALT_A]: 520,
  },
  // Features go in by their tags' order, as opentype.js writes them.
  (made, index) => {
    made.substitution.addLigature(
      'liga',
      { sub: [index('f'), index('i')], by: index(FI) },
      'latn',
    );
    made.substitution.addSingle(
      'onum',
      { sub: index('1'), by: index(OLD_ONE) },
      'latn',
    );
    made.substitution.addAlternate(
      'salt',
      { sub: index('a'), by: [index(ALT_A)] },
      'latn',
    );
    made.substitution.addSingle(
      'smcp',
      { sub: index('a'), by: index(SMALL_A) },
      'latn',
    );
  },
);
const FACES: OutlineFace[] = [{ font, ranges: null }];

const features = (more: Partial<TextFeatures> = {}): TextFeatures => ({
  liga: true,
  tags: [],
  smallCaps: 'off',
  alternate: 0,
  ...more,
});

const shaped = (text: string, more: Partial<TextFeatures> = {}) => {
  const made = shapeText(FACES, text, 100, features(more));
  if ('missing' in made) throw new Error(made.missing);
  return made;
};

const indexOf = (char: string) => font.charToGlyph(char).index;

describe('OpenType features', () => {
  it('asks for nothing at the defaults', () => {
    expect(textFeatures({})).toBeNull();
    expect(
      textFeatures({
        ligatures: 'standard',
        smallCaps: 'off',
        figures: 'default',
        alternates: 'none',
      }),
    ).toBeNull();
    expect(
      textFeatures({
        ligatures: 'discretionary',
        figures: 'tabular-oldstyle',
        alternates: 'ss02',
        smallCaps: 'all-small',
      }),
    ).toEqual({
      liga: true,
      tags: ['dlig', 'onum', 'tnum', 'ss02', 'c2sc', 'smcp'],
      smallCaps: 'all-small',
      alternate: 0,
    });
    expect(textFeatures({ ligatures: 'off' })?.liga).toBe(false);
  });

  it('joins letters into a ligature, unless turned off', () => {
    const joined = shaped('fi');
    expect(joined.glyphs.map((each) => each.glyph.index)).toEqual([
      indexOf(FI),
    ]);
    expect(joined.width).toBeCloseTo(55, 9);
    const apart = shaped('fi', { liga: false });
    expect(apart.glyphs).toHaveLength(2);
    expect(apart.width).toBeCloseTo(60, 9);
  });

  it('swaps in figures, alternates and the font’s small capitals', () => {
    expect(shaped('1', { tags: ['onum'] }).glyphs[0].glyph.index).toBe(
      indexOf(OLD_ONE),
    );
    expect(shaped('a', { tags: ['salt'] }).glyphs[0].glyph.index).toBe(
      indexOf(ALT_A),
    );
    const small = shaped('a', { tags: ['smcp'], smallCaps: 'small' });
    expect(small.glyphs[0].glyph.index).toBe(indexOf(SMALL_A));
    expect(small.glyphs[0].size).toBe(100);
  });

  it('takes the alternate form chosen, as the Glyphs panel does', () => {
    expect(textFeatures({ alternate: 1 })).toMatchObject({
      tags: [],
      alternate: 1,
    });
    expect(glyphAlternates(FACES, 'a')).toBe(1);
    expect(glyphAlternates(FACES, 'b')).toBe(0);
    const picked = shaped('ab', { alternate: 1 });
    expect(picked.glyphs.map((each) => each.glyph.index)).toEqual([
      indexOf(ALT_A),
      indexOf('b'),
    ]);
    // Past the last: as it is.
    expect(shaped('a', { alternate: 2 }).glyphs[0].glyph.index).toBe(
      indexOf('a'),
    );
  });

  it('makes small capitals from capitals where the font has none', () => {
    const small = shaped('bB', { tags: ['smcp'], smallCaps: 'small' });
    // b: a smaller B; B stays a capital.
    expect(small.glyphs.map((each) => each.glyph.index)).toEqual([
      indexOf('B'),
      indexOf('B'),
    ]);
    expect(small.glyphs[0].size).toBe(100 * MADE_SMALL_CAPS);
    expect(small.glyphs[1].x).toBeCloseTo(60 * MADE_SMALL_CAPS, 9);
    // All small caps: the capital too.
    const all = shaped('B', {
      tags: ['c2sc', 'smcp'],
      smallCaps: 'all-small',
    });
    expect(all.glyphs[0].size).toBe(100 * MADE_SMALL_CAPS);
  });

  it('spaces after every glyph, and says which letter is missing', () => {
    const spaced = shapeText(FACES, 'ab', 100, features(), 10);
    expect('missing' in spaced ? 0 : spaced.width).toBeCloseTo(120, 9);
    expect(shapeText(FACES, 'aQ', 100, features())).toEqual({ missing: 'Q' });
  });

  it('outlines text with features from the font’s tables', () => {
    const props = {
      text: 'fi',
      font: 'g:Inter',
      weight: 400,
      size: 10,
      color: '#ffffff',
      uppercase: false,
      align: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      position: 'free',
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 0 },
      fit: 'wrap',
      margin: 5,
      outline: 'transparent',
      outlineWidth: 12,
      shadow: false,
      background: 'transparent',
      repeat: false,
      angle: -30,
      gap: 80,
    };
    const image = { width: 1000, height: 500 };
    const plain = textOutline(props, image, FACES);
    const apart = textOutline({ ...props, ligatures: 'off' }, image, FACES);
    if (isOutlineProblem(plain) || isOutlineProblem(apart)) {
      throw new Error('no outline');
    }
    // Without features the canvas's letters: two boxes. With ligatures off
    // too: the features path keeps them two.
    expect(plain.path).toHaveLength(2);
    expect(apart.path).toHaveLength(2);
    const joined = textOutline(
      { ...props, ligatures: 'discretionary' },
      image,
      FACES,
    );
    // Standard ligatures stay on with discretionary ones: one glyph.
    expect(isOutlineProblem(joined) ? -1 : joined.path.length).toBe(1);
  });

  it('sets a styled range with its own features', () => {
    const props = {
      text: 'fifi',
      font: 'g:Inter',
      weight: 400,
      size: 10,
      color: '#ffffff',
      uppercase: false,
      align: 'left',
      lineHeight: 1.2,
      letterSpacing: 0,
      position: 'free',
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 0 },
      fit: 'wrap',
      margin: 5,
      outline: 'transparent',
      outlineWidth: 12,
      shadow: false,
      background: 'transparent',
      repeat: false,
      angle: -30,
      gap: 80,
      runs: [{ start: 2, end: 4, ligatures: 'discretionary' }],
    };
    const made = textOutline(props, { width: 1000, height: 500 }, FACES);
    if (isOutlineProblem(made)) throw new Error('no outline');
    // The first fi apart, the second joined.
    expect(made.path).toHaveLength(3);
  });
});
