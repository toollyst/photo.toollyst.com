import { describe, expect, it } from 'vitest';
import { columnParts, standsUpright } from '../../src/layers/text/layout';
import {
  type Measurer,
  piecesBounds,
  planText,
  type TextPlan,
  warpPoint,
} from '../../src/layers/text/plan';
import { text as textLayer } from '../../src/layers/text/spec';
import { normalizeProps } from '../../src/schema';

const IMAGE = { width: 1000, height: 500 };

/** Every letter half an em wide; the baseline 0.8 em below the top. */
const measure: Measurer = Object.assign(
  (px: number) => ({
    measureText: (text: string) => ({
      width: (Array.from(text).length * px) / 2,
    }),
  }),
  { baseline: (px: number) => px * 0.8 },
);

/** A text layer's props: free in a box, wrapped at 10% of the short side (50 px). */
const text = (more: Record<string, unknown> = {}) => ({
  text: 'HH',
  font: 'sans',
  weight: 400,
  size: 10,
  color: '#ff0000',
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
  ...more,
});

const plan = (more: Record<string, unknown>) => {
  const made = planText(text(more), IMAGE, measure);
  if (!made) throw new Error('no plan');
  return made;
};

/** A straight path across the middle of the box, left to right. */
const ACROSS = [
  {
    closed: false,
    points: [
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5 },
    ],
  },
];

describe('planning text', () => {
  it('keeps plain lines as they were', () => {
    const made = plan({});
    expect(made.pieces).toBeNull();
    expect(made.warp).toBeNull();
    expect(made.lines).toEqual([{ text: 'HH', x: -400, y: -125 }]);
    expect(made.block).toEqual({ x: -400, y: -125, width: 50, height: 50 });
  });

  it('sets vertical type in columns, right to left', () => {
    const made = plan({ orientation: 'vertical', text: '한글\nAB' });
    expect(made.lines).toEqual([]);
    const pieces = made.pieces ?? [];
    // Two upright letters down the first column, from the box's right edge.
    expect(pieces[0]).toMatchObject({ text: '한', m: [1, 0, 0, 1] });
    expect(pieces[0].x).toBeCloseTo(400 - 25 - 12.5, 9);
    expect(pieces[0].y).toBeCloseTo(-125 + 40, 9);
    expect(pieces[1].y - pieces[0].y).toBeCloseTo(50, 9);
    // Latin lies on its side in the next column, 1.2 em to the left.
    expect(pieces[2]).toMatchObject({ text: 'AB', m: [0, 1, -1, 0] });
    const middle = 400 - 25 - 60;
    // Turned a quarter, its em (40 above the baseline, 10 below) across the column.
    expect(pieces[2].x).toBeCloseTo(middle - 40 + 25, 9);
    expect(pieces[2].y).toBeCloseTo(-125, 9);
    // The block: two columns wide, as tall as the longer one.
    expect(made.block.width).toBeCloseTo(50 + 60, 9);
    expect(made.block.height).toBeCloseTo(100, 9);
  });

  it('stands Latin up in vertical type when asked', () => {
    const made = plan({ orientation: 'vertical', text: 'AB', upright: true });
    expect(made.pieces?.map((piece) => piece.m)).toEqual([
      [1, 0, 0, 1],
      [1, 0, 0, 1],
    ]);
    expect(standsUpright('가')).toBe(true);
    expect(standsUpright('漢')).toBe(true);
    expect(standsUpright('か')).toBe(true);
    expect(standsUpright('A')).toBe(false);
  });

  it('turns full-width brackets, carries commas and full stops to the top right, and lays long vowel marks on their side', () => {
    expect(columnParts('「はい。」', false)).toEqual([
      { text: '「', upright: false },
      { text: 'は', upright: true },
      { text: 'い', upright: true },
      { text: '。', upright: true, corner: 'square' },
      { text: '」', upright: false },
    ]);
    expect(columnParts('ラーメン', false)).toEqual([
      { text: 'ラ', upright: true },
      { text: 'ー', upright: false },
      { text: 'メ', upright: true },
      { text: 'ン', upright: true },
    ]);
  });

  it('sets a short run of digits across its column (tate-chu-yoko)', () => {
    expect(columnParts('12월 2026', false, 2)).toEqual([
      { text: '12', upright: true, across: true },
      { text: '월', upright: true },
      { text: ' 2026', upright: false },
    ]);
    const made = plan({
      orientation: 'vertical',
      text: '12월',
      acrossDigits: 2,
    });
    const [digits, month] = made.pieces ?? [];
    // Two half-em digits are an em: across in one em, then the next letter.
    expect(digits).toMatchObject({ text: '12', m: [1, 0, 0, 1] });
    expect(digits.x).toBeCloseTo(400 - 25 - 25, 9);
    expect(month.y - digits.y).toBeCloseTo(50, 9);
    // Four narrowed into the em.
    const four = plan({
      orientation: 'vertical',
      text: '2026',
      acrossDigits: 4,
    });
    expect(four.pieces?.[0].m).toEqual([0.5, 0, 0, 1]);
    expect(four.pieces?.[0].x).toBeCloseTo(400 - 25 - 25, 9);
  });

  it('sets text along a path, a letter at a time', () => {
    const made = plan({ text: 'ABC', path: ACROSS });
    const pieces = made.pieces ?? [];
    expect(pieces.map((piece) => piece.text)).toEqual(['A', 'B', 'C']);
    // From the path's start, each on its baseline on the path.
    expect(pieces[0].x).toBeCloseTo(-400, 9);
    expect(pieces[1].x).toBeCloseTo(-375, 9);
    expect(pieces.every((piece) => Math.abs(piece.y) < 1e-9)).toBe(true);
    expect(pieces[0].m[0]).toBeCloseTo(1, 9);
    expect(made.hidden).toBe(0);
  });

  it('starts, centers, flips and shifts text on its path', () => {
    const started = plan({ text: 'A', path: ACROSS, pathStart: 50 });
    expect(started.pieces?.[0].x).toBeCloseTo(0, 9);
    const centred = plan({ text: 'AB', path: ACROSS, align: 'center' });
    expect(centred.pieces?.[0].x).toBeCloseTo(-25, 9);
    // Flipped: from the other end, upside down.
    const flipped = plan({ text: 'A', path: ACROSS, pathFlip: true });
    expect(flipped.pieces?.[0].x).toBeCloseTo(400, 9);
    expect(flipped.pieces?.[0].m[0]).toBeCloseTo(-1, 9);
    // Raised half an em off the path.
    const raised = plan({ text: 'A', path: ACROSS, baselineShift: 50 });
    expect(raised.pieces?.[0].y).toBeCloseTo(-25, 9);
  });

  it('turns letters with a curve, and leaves out what runs past its end', () => {
    // Up the box's left side, then along its top.
    const corner = [
      {
        closed: false,
        points: [
          { x: 0, y: 1 },
          { x: 0, y: 0 },
          { x: 0.1, y: 0 },
        ],
      },
    ];
    const made = plan({ text: 'ABCDEFGHIJKLMNO', path: corner });
    const pieces = made.pieces ?? [];
    // Going up: turned a quarter back.
    expect(Math.atan2(pieces[0].m[1], pieces[0].m[0])).toBeCloseTo(
      -Math.PI / 2,
      9,
    );
    // The path is 250 + 80 px long; letters are 25 px: 13 fit, two do not.
    expect(pieces.length + made.hidden).toBe(15);
    expect(made.hidden).toBe(2);
  });

  it('says where the letters on a path are', () => {
    // Two letters from the path's start, each half an em across, an em tall.
    const made = plan({ text: 'AB', path: ACROSS });
    expect(piecesBounds(made, measure)).toEqual({
      x: -400,
      y: -40,
      width: 50,
      height: 50,
    });
    expect(piecesBounds(plan({ text: 'A' }), measure)).toBeNull();
  });

  it('runs text on a closed path past its start, as in Illustrator', () => {
    // Around the box (800 by 250): 2100 px, from its top left corner.
    const around = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
        ],
      },
    ];
    // Started just before the end, the second letter goes on along the top.
    const seam = plan({ text: 'AB', path: around, pathStart: 99 });
    expect(seam.hidden).toBe(0);
    expect(seam.pieces?.[1].x).toBeCloseTo(-400 + 16.5 - 12.5, 6);
    // Centred: across the loop from where it starts, down the right side.
    const centred = plan({ text: 'AB', path: around, align: 'center' });
    expect(centred.hidden).toBe(0);
    expect(
      centred.pieces?.every((piece) => Math.abs(piece.x - 400) < 1e-6),
    ).toBe(true);
    // Right: ending where it starts, up the left side.
    const right = plan({ text: 'AB', path: around, align: 'right' });
    expect(right.hidden).toBe(0);
    expect(right.pieces?.every((piece) => Math.abs(piece.x + 400) < 1e-6)).toBe(
      true,
    );
    // Longer than the loop: what goes round onto itself is left out.
    const long = plan({ text: 'A'.repeat(90), path: around, pathStart: 50 });
    expect(long.hidden).toBe(6);
    // 64.6 letters of 32.5 px: the 65th would run into the first.
    const near = plan({ text: 'A'.repeat(70), path: around, size: 13 });
    expect(near.hidden).toBe(6);
  });

  it('stands letters as the path effect says', () => {
    const slope = [
      {
        closed: false,
        points: [
          { x: 0, y: 1 },
          { x: 1, y: 0 },
        ],
      },
    ];
    const at = (effect: string) =>
      (plan({ text: 'A', path: slope, pathEffect: effect }).pieces ?? [])[0].m;
    // Rainbow turns; skew keeps the sides upright; stair does neither.
    const turn = at('rainbow');
    expect(turn[1]).toBeLessThan(0);
    const skew = at('skew');
    expect(skew[2]).toBe(0);
    expect(skew[3]).toBe(1);
    expect(at('stair')).toEqual([1, 0, 0, 1]);
    const ribbon = at('ribbon');
    expect(ribbon[1]).toBe(0);
  });

  it('bends the block by its warp, the box behind with it', () => {
    const made: TextPlan = plan({
      warp: 'arc',
      warpBend: 50,
      background: '#000000',
    });
    expect(made.warp).not.toBeNull();
    // The block is the box behind the text.
    expect(made.block).toMatchObject({
      x: made.background?.x,
      width: made.background?.width,
    });
    const bend = warpPoint(made);
    const { block } = made;
    const [x, y] = bend?.(block.x + block.width / 2, block.y) ?? [0, 0];
    expect(x).toBeCloseTo(block.x + block.width / 2, 9);
    expect(y).toBeCloseTo(block.y, 9);
    // No bend, no warp.
    expect(plan({ warp: 'arc', warpBend: 0 }).warp).toBeNull();
    // Text on a path is never warped.
    expect(plan({ warp: 'arc', path: ACROSS }).warp).toBeNull();
  });
});

describe('long text', () => {
  const words = (letters: number) =>
    Array.from({ length: Math.ceil(letters / 6) }, (_, k) =>
      k % 40 === 39 ? 'words\n' : 'words ',
    )
      .join('')
      .slice(0, letters);

  it('keeps every letter: a text has no most', () => {
    const long = words(200_000);
    expect(normalizeProps(textLayer.props, { text: long }).text).toHaveLength(
      200_000,
    );
  });

  it('lays out in work that grows with the letters, not faster', () => {
    // What it measures, counted: the same on a busy machine as an idle one.
    const workOf = (letters: number, paragraphs: boolean) => {
      let work = 0;
      const counting: Measurer = Object.assign(
        (px: number) => ({
          measureText: (part: string) => {
            work += part.length + 1;
            return { width: (Array.from(part).length * px) / 2 };
          },
        }),
        { baseline: (px: number) => px * 0.8 },
      );
      const said = paragraphs
        ? words(letters)
        : words(letters).replace(/\n/g, ' ');
      const made = planText(text({ text: said, size: 1 }), IMAGE, counting);
      expect(made?.lines.length).toBeGreaterThan(letters / 400);
      return work;
    };
    for (const paragraphs of [true, false]) {
      const short = workOf(20_000, paragraphs);
      const long = workOf(200_000, paragraphs);
      // Ten times the letters: ten times the work (a hundred if square).
      expect(long / short).toBeLessThan(12);
    }
  });
});
