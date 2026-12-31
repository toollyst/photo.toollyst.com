import { describe, expect, it } from 'vitest';

import {
  normalizeRuns,
  spliceRuns,
  styleAt,
  styleRuns,
} from '../../src/core/text/text-runs';
import { type Measurer, planText } from '../../src/layers/text/plan';
import { fontsOf, isRich, richText } from '../../src/layers/text/rich';

describe('text runs', () => {
  it('keeps runs apart, the later over the earlier, joined where they match', () => {
    expect(
      normalizeRuns([
        { start: 0, end: 4, color: '#ff0000' },
        { start: 2, end: 6, weight: 900 },
        { start: 6, end: 8, weight: 900 },
        { start: 9, end: 9, color: '#000000' },
        { start: 1, end: 3, nonsense: true },
      ]),
    ).toEqual([
      { start: 0, end: 2, color: '#ff0000' },
      { start: 2, end: 4, color: '#ff0000', weight: 900 },
      { start: 4, end: 8, weight: 900 },
    ]);
  });

  it('styles a range over what is there, null taking a setting away', () => {
    const runs = styleRuns([], 0, 5, { color: '#ff0000', underline: true });
    const after = styleRuns(runs, 3, 8, { underline: null, scale: 200 });
    expect(after).toEqual([
      { start: 0, end: 3, color: '#ff0000', underline: true },
      { start: 3, end: 5, color: '#ff0000', scale: 200 },
      { start: 5, end: 8, scale: 200 },
    ]);
    expect(styleAt(after, 4)).toEqual({ color: '#ff0000', scale: 200 });
    expect(styleAt(after, 9)).toEqual({});
  });

  it('moves runs with an edit, new letters taking the style before them', () => {
    const runs = [{ start: 2, end: 5, color: '#ff0000' }];
    // Typed at the end of the red word: red too.
    expect(spliceRuns(runs, 5, 5, 3)).toEqual([
      { start: 2, end: 8, color: '#ff0000' },
    ]);
    // Two letters before it cut: it moves back.
    expect(spliceRuns(runs, 0, 2, 0)).toEqual([
      { start: 0, end: 3, color: '#ff0000' },
    ]);
    // Its middle replaced: the new letters take the red they replace.
    expect(spliceRuns(runs, 3, 4, 2)).toEqual([
      { start: 2, end: 6, color: '#ff0000' },
    ]);
    // Plain letters and its start replaced: plain, as the first replaced.
    expect(spliceRuns(runs, 1, 3, 1)).toEqual([
      { start: 2, end: 4, color: '#ff0000' },
    ]);
  });
});

const IMAGE = { width: 1000, height: 500 };

/** Every letter half an em wide in every font; the baseline 0.8 em below the top. */
const measurer = (_props: Record<string, unknown>): Measurer =>
  Object.assign(
    (px: number) => ({
      measureText: (text: string) => ({
        width: (Array.from(text).length * px) / 2,
      }),
    }),
    {
      baseline: (px: number) => px * 0.8,
      styled: (style: Record<string, unknown>) => measurer(style),
    },
  );

const text = (more: Record<string, unknown> = {}) => ({
  text: 'AB CD',
  font: 'sans',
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
  runs: [],
  ...more,
});

const plan = (more: Record<string, unknown>) => {
  const props = text(more);
  const made = planText(props, IMAGE, measurer(props));
  if (!made) throw new Error('no plan');
  return made;
};

describe('styled text', () => {
  it('lists each style once, the layer’s own first, with the fonts it uses', () => {
    const props = text({
      text: 'Big and red',
      runs: [
        { start: 0, end: 3, scale: 200 },
        { start: 8, end: 11, color: '#ff0000', font: 'g:Inter' },
      ],
    });
    const rich = richText(props);
    expect(rich?.styles.map((style) => style.scale)).toEqual([1, 2, 1]);
    expect(rich?.paragraphs[0].spans).toEqual([
      { text: 'Big', style: 1 },
      { text: ' and ', style: 0 },
      { text: 'red', style: 2 },
    ]);
    expect(fontsOf(props).map((font) => [font.props.font, font.text])).toEqual([
      ['sans', ' and Big'],
      ['g:Inter', 'red'],
    ]);
  });

  it('draws italic in the font’s own italics, or slants a font without', () => {
    const own = text({
      text: 'Upright lean',
      font: 'g:Lora',
      runs: [{ start: 8, end: 12, italic: true }],
    });
    const rich = richText(own);
    // Lora has italics: the letters draw from them, unslanted.
    expect(rich?.styles.map((style) => style.linear[2])).toEqual([0, 0]);
    expect(fontsOf(own).map((font) => font.props.italic ?? false)).toEqual([
      false,
      true,
    ]);
    const slant = richText(text({ ...own, font: 'g:Oswald' }));
    expect(slant?.styles[1].linear[2]).toBeLessThan(0);
    // A whole layer in italics is set as plain lines with its own italics,
    // slanted letters by this layout.
    expect(isRich(text({ text: 'All', font: 'g:Lora', italic: true }))).toBe(
      false,
    );
    expect(isRich(text({ text: 'All', font: 'sans', italic: true }))).toBe(
      true,
    );
  });

  it('sets larger letters on the same baseline, the line as tall as them', () => {
    // 50 px text: "AB" at twice the size (an em is 100 px, a letter 50).
    const made = plan({ runs: [{ start: 0, end: 2, scale: 200 }] });
    const [big, small, more] = made.pieces ?? [];
    expect(made.styles?.map((style) => style.px)).toEqual([50, 100]);
    expect(big).toMatchObject({ text: 'AB', s: 1 });
    expect(small).toMatchObject({ text: 'CD', s: 0 });
    expect(more).toBeUndefined();
    // Both on the big letters' baseline: 0.8 of 100 px under the box's top.
    expect(big.y).toBeCloseTo(-125 + 80);
    expect(small.y).toBeCloseTo(big.y);
    // "AB" is 100 px, the space 25: CD starts 125 px along.
    expect(small.x - big.x).toBeCloseTo(125);
  });

  it('raises superscript and makes it smaller, and draws underlines', () => {
    const made = plan({
      text: 'x2',
      runs: [
        { start: 1, end: 2, script: 'superscript' },
        { start: 0, end: 1, underline: true },
      ],
    });
    const [x, two] = made.pieces ?? [];
    expect(made.styles?.[two.s ?? 0].px).toBeCloseTo(50 * 0.583);
    expect(x.y - two.y).toBeCloseTo(50 * 0.333);
    expect(made.rules).toHaveLength(1);
    expect(made.rules?.[0]).toMatchObject({ x: x.x, width: 25 });
  });

  it('justifies lines to the box, the last one left', () => {
    // The box's inside is 800 px; each word 2 letters (50 px) at 50 px.
    const words = Array.from({ length: 40 }, () => 'ab').join(' ');
    const made = plan({ text: words, align: 'justify' });
    const pieces = made.pieces ?? [];
    const lines = [...new Set(pieces.map((piece) => piece.y))];
    expect(lines.length).toBeGreaterThan(2);
    const onLine = (y: number) => pieces.filter((piece) => piece.y === y);
    const first = onLine(lines[0]);
    const end = first[first.length - 1];
    // A full line reaches the right of the box: 800 px from its left.
    expect(end.x + 50 - first[0].x).toBeCloseTo(800);
    const last = onLine(lines[lines.length - 1]);
    expect(last[0].x).toBeCloseTo(first[0].x);
    expect(made.broken).toBe(false);
  });

  it('indents a paragraph and spaces it from the one before', () => {
    const made = plan({
      text: 'ab\ncd',
      runs: [{ start: 3, end: 5, indentLeft: 100, spaceBefore: 50 }],
    });
    const [ab, cd] = made.pieces ?? [];
    // 100% of 50 px in, and 1.2 lines + 25 px down.
    expect(cd.x - ab.x).toBeCloseTo(50);
    expect(cd.y - ab.y).toBeCloseTo(60 + 25);
  });

  it('sets a paragraph indented past its box, and spaces it back up (RT-187)', () => {
    // 1296 pt on 6 pt type: 21,600% of the size, ten thousand pixels in a
    // 640 px wide box. Each paragraph still sets every letter, a letter a
    // line where there is no room, line by line or composed.
    const words = 'one two three\nfour five';
    for (const composer of ['single-line', 'every-line']) {
      for (const align of ['left', 'justify', 'right']) {
        const made = plan({
          text: words,
          composer,
          align,
          hyphenate: true,
          runs: [
            {
              start: 0,
              end: 13,
              indentLeft: 21600,
              indentRight: 21600,
              indentFirst: -21600,
            },
            { start: 14, end: 23, indentLeft: -21600, spaceBefore: -21600 },
          ],
        });
        const pieces = made.pieces ?? [];
        const letters = (text: string) => text.replace(/[\s-]/g, '');
        expect(letters(pieces.map((piece) => piece.text).join(''))).toBe(
          letters(words),
        );
        expect(
          pieces.every(
            (piece) => Number.isFinite(piece.x) && Number.isFinite(piece.y),
          ),
        ).toBe(true);
        // The second paragraph is 21,600% of 50 px above where it would be.
        const four = pieces.find((piece) => piece.text.startsWith('f'));
        expect(four && four.y < (pieces[0]?.y ?? 0)).toBe(true);
        // The block still runs down from the first line: warped text is
        // drawn on a canvas of the block's size first.
        expect(made.block.height).toBeGreaterThan(0);
      }
    }
  });

  it('turns each letter of a range about its own middle', () => {
    const made = plan({
      text: 'abc',
      runs: [{ start: 1, end: 3, rotation: 90 }],
    });
    const [a, b, c] = made.pieces ?? [];
    expect(made.pieces).toHaveLength(3);
    expect(a.m).toEqual([1, 0, 0, 1]);
    // A quarter turn counterclockwise: along the baseline goes up.
    expect(b.m[0]).toBeCloseTo(0);
    expect(b.m[1]).toBeCloseTo(-1);
    // Each turned letter's middle stays where it was: 12.5 px along, 17.5 up.
    const middle = (piece: typeof b) => ({
      x: piece.x + piece.m[0] * 12.5 + piece.m[2] * -17.5,
      y: piece.y + piece.m[1] * 12.5 + piece.m[3] * -17.5,
    });
    const left = a.x;
    expect(middle(b).x).toBeCloseTo(left + 25 + 12.5);
    expect(middle(c).x).toBeCloseTo(left + 50 + 12.5);
    expect(middle(c).y).toBeCloseTo(a.y - 17.5);
  });

  it('moves a touched letter along the line, the letters after it staying (Touch Type)', () => {
    const made = plan({
      text: 'abc',
      runs: [{ start: 1, end: 2, nudge: 40, underline: true }],
    });
    const [a, b, c] = made.pieces ?? [];
    // Each letter 25 px at 50 px: b is moved 40% of 50 px, c is not.
    expect(b.x - a.x).toBeCloseTo(25 + 20);
    expect(c.x - a.x).toBeCloseTo(50);
    expect(b.y).toBeCloseTo(a.y);
    // Its underline stays under where it is set.
    expect(made.rules?.[0]).toMatchObject({ x: a.x + 25, width: 25 });
  });

  it('sets styled letters along a path, each its own size', () => {
    const made = plan({
      text: 'ab',
      fit: 'fill',
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0.5, in: null, out: null },
            { x: 1, y: 0.5, in: null, out: null },
          ],
        },
      ],
      runs: [{ start: 1, end: 2, scale: 200, color: '#ff0000' }],
    });
    const [a, b] = made.pieces ?? [];
    expect(a.s).toBe(0);
    expect(b.s).toBe(1);
    // "a" is 25 px wide, "b" 50: their middles 37.5 px apart.
    expect(b.x + 25 - (a.x + 12.5)).toBeCloseTo(37.5);
  });
});
