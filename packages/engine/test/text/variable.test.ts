import { parse } from 'opentype.js';
import { describe, expect, it } from 'vitest';
import { pathExtent } from '../../src/core/path/vector-path';
import {
  changeVariations,
  parseVariations,
  variationsText,
  withinAxes,
} from '../../src/core/text/font-variations';
import { normalizeRuns } from '../../src/core/text/text-runs';
import {
  isOutlineProblem,
  type OutlineFont,
  type OutlineGlyph,
  textOutline,
} from '../../src/layers/text/outline';
import { shapeText, textFeatures } from '../../src/layers/text/shape';
import { fontAxesOf, variedGlyph } from '../../src/layers/text/variable';
import { variableFontFile } from '../../testing/variable-font';

const font = () => parse(variableFontFile()) as unknown as OutlineFont;

/** The farthest right a glyph's outline reaches at `size` px. */
const rightOf = (glyph: OutlineGlyph, size = 1000) =>
  Math.max(
    ...glyph
      .getPath(0, 0, size)
      .commands.flatMap((c) => ('x' in c ? [c.x] : [])),
  );

describe('font variations as text keeps them', () => {
  it('reads CSS’s font-variation-settings, quoted or not', () => {
    expect(parseVariations('"wght" 650, "wdth" 80')).toEqual({
      wght: 650,
      wdth: 80,
    });
    expect(parseVariations("'opsz' 12.5")).toEqual({ opsz: 12.5 });
    expect(parseVariations('wght 300 slnt -10')).toEqual({
      wght: 300,
      slnt: -10,
    });
    expect(parseVariations({ wght: 500, bad: 1, XOPQ: 'x' })).toEqual({
      wght: 500,
    });
    expect(parseVariations('normal')).toEqual({});
    expect(parseVariations(undefined)).toEqual({});
  });

  it('writes them back, changes and holds them to a font', () => {
    expect(variationsText({ wght: 650, wdth: 80 })).toBe(
      '"wght" 650, "wdth" 80',
    );
    expect(
      changeVariations({ wght: 650, wdth: 80 }, { wdth: null, slnt: -5 }),
    ).toEqual({ wght: 650, slnt: -5 });
    expect(
      withinAxes({ wght: 1200, wdth: 80 }, [
        { tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 },
      ]),
    ).toEqual({ wght: 900 });
  });

  it('is a character setting on a range too', () => {
    expect(
      normalizeRuns([
        { start: 0, end: 2, variations: "'wght' 700" },
        { start: 2, end: 4, variations: 'nothing' },
      ]),
    ).toEqual([{ start: 0, end: 2, variations: '"wght" 700' }]);
  });
});

describe('a variable font’s letters', () => {
  it('reads the axes and named instances', () => {
    expect(fontAxesOf(font())).toEqual({
      axes: [{ tag: 'wght', name: 'Weight', min: 100, default: 400, max: 900 }],
      instances: [
        { name: 'Light', axes: { wght: 300 } },
        { name: 'Bold', axes: { wght: 700 } },
      ],
    });
  });

  it('draws a letter at its axes, held to their range', () => {
    const f = font();
    const bar = f.charToGlyph('I');
    expect(rightOf(bar)).toBeCloseTo(150);
    // Halfway from the default to the heaviest: the edge halfway out.
    expect(rightOf(variedGlyph(f, bar, { wght: 650 }))).toBeCloseTo(350);
    expect(rightOf(variedGlyph(f, bar, { wght: 900 }))).toBeCloseTo(550);
    expect(rightOf(variedGlyph(f, bar, { wght: 5000 }))).toBeCloseTo(550);
    // Lighter than the default: this font only varies toward heavy.
    expect(rightOf(variedGlyph(f, bar, { wght: 100 }))).toBeCloseTo(150);
    // An axis it hasn't: the glyph as it is.
    expect(variedGlyph(f, bar, { wdth: 50 })).toBe(bar);
    // Scaled to the size like opentype.js's own outlines.
    expect(rightOf(variedGlyph(f, bar, { wght: 900 }), 20)).toBeCloseTo(11);
  });

  it('leaves the font at its default for others', () => {
    const f = font();
    const bar = f.charToGlyph('I');
    variedGlyph(f, bar, { wght: 900 });
    expect(rightOf(bar)).toBeCloseTo(150);
    expect(bar.advanceWidth).toBe(600);
  });

  it('a font that doesn’t vary draws as it is', () => {
    const f = font();
    delete (f.tables as Record<string, unknown>).fvar;
    const bar = f.charToGlyph('I');
    expect(variedGlyph(f, bar, { wght: 900 })).toBe(bar);
  });

  it('sets text at its axes', () => {
    const features = textFeatures({ variations: '"wght" 900' });
    expect(features).toMatchObject({ variation: { wght: 900 } });
    expect(textFeatures({ variations: '' })).toBeNull();
    if (!features) throw new Error('no features');
    const faces = [{ font: font(), ranges: null }];
    const shaped = shapeText(faces, 'II', 100, features);
    if ('missing' in shaped) throw new Error(shaped.missing);
    expect(shaped.width).toBeCloseTo(120);
    expect(
      rightOf(shaped.glyphs[1].glyph, 100) + shaped.glyphs[1].x,
    ).toBeCloseTo(60 + 55);
  });

  it('draws a text layer’s outlines at its axes', () => {
    const faces = [{ font: font(), ranges: null }];
    /** The right edge of "II" at 50 px, free in a box. */
    const right = (variations: string, weight = 400) => {
      const made = textOutline(
        {
          text: 'II',
          weight,
          font: 'a:font',
          size: 10,
          color: '#000000',
          align: 'left',
          position: 'free',
          placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 0 },
          fit: 'wrap',
          variations,
        },
        { width: 1000, height: 500 },
        faces,
      );
      if (isOutlineProblem(made)) throw new Error(made.problem);
      const extent = pathExtent(made.path);
      return made.cx + extent.x + extent.width;
    };
    // The second bar's right edge 400 units further out, of a 1000-unit em at 50 px.
    expect(right('"wght" 900') - right('')).toBeCloseTo(20);
    expect(right('"wght" 650') - right('')).toBeCloseTo(10);
    // Without axes, its weight on the weight axis, as a browser draws it:
    // 700 is 300 of the 500 from the default to the heaviest.
    expect(right('', 700) - right('')).toBeCloseTo(12);
    // Its axes win over its weight.
    expect(right('"wght" 400', 700)).toBeCloseTo(right(''));
  });
});
