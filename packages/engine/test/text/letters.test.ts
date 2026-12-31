import { describe, expect, it } from 'vitest';
import {
  lettersOf,
  type TextLetters,
  withLetters,
} from '../../src/layers/text/letters';
import { type Measurer, planText } from '../../src/layers/text/plan';

const IMAGE = { width: 1000, height: 500 };

const wide = (char: string) => ('il. '.includes(char) ? 0.3 : 0.5);
/** Letters of two widths, the baseline 0.8 em below the top, a style's spacing with them. */
const measured = (props: Record<string, unknown>): Measurer =>
  Object.assign(
    (px: number) => ({
      measureText: (text: string) => ({
        width: Array.from(text).reduce(
          (sum, char) =>
            char === '\u200b'
              ? sum
              : sum +
                px * (wide(char) + Number(props.letterSpacing ?? 0) / 100),
          0,
        ),
      }),
    }),
    {
      baseline: (px: number) => px * 0.8,
      styled: (style: Record<string, unknown>) => measured(style),
    },
  );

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
  background: 'transparent',
  repeat: false,
  ...more,
});

const made = (more: Record<string, unknown> = {}) => {
  const props = text(more);
  const plan = planText(withLetters(props), IMAGE, measured(props));
  if (!plan) throw new Error('no plan');
  return { props, plan, letters: lettersOf(props, plan, measured(props)) };
};
const middle = (shape: readonly [number, number][]) => [
  shape.reduce((sum, [x]) => sum + x, 0) / shape.length,
  shape.reduce((sum, [, y]) => sum + y, 0) / shape.length,
];
const HELLO =
  'The quick  brown fox\njumps over the lazy dog, again\n\nand again. ';

/** Every letter seen is found again where it stands, from either half of it. */
const holds = (letters: TextLetters, of: string, sizes = false) => {
  let seen = 0;
  Array.from(of).forEach((char, index) => {
    const box = letters.letter(index);
    if (!box) return;
    seen += 1;
    const [x, y] = middle(box);
    expect(letters.letterAt(x, y), `${index} ${char}`).toBe(index);
    const [a, b] = [middle([box[0], box[3]]), middle([box[1], box[2]])];
    const third = (from: number[], to: number[]) =>
      [
        from[0] + (to[0] - from[0]) / 4,
        from[1] + (to[1] - from[1]) / 4,
      ] as const;
    expect(letters.at(...third(a, b)).index, `before ${index}`).toBe(index);
    expect(letters.at(...third(b, a)).index, `after ${index}`).toBe(index + 1);
    const start = letters.caret(index);
    expect(start && middle(start)[0]).toBeCloseTo(a[0], 5);
    // In letters of two sizes a caret is as tall as the letter before it.
    if (!sizes) expect(start && middle(start)[1]).toBeCloseTo(a[1], 5);
  });
  return seen;
};

const RUNS = [
  { start: 4, end: 9, scale: 160, color: '#00ff00' },
  { start: 22, end: 30, letterSpacing: 20 },
];
const WAVE = [
  {
    closed: false,
    points: [
      { x: 0, y: 0.5, out: { x: 0.3, y: -0.6 } },
      { x: 1, y: 0.5, in: { x: 0.7, y: 1.4 } },
    ],
  },
];

describe('where letters are', () => {
  it.each<[string, Record<string, unknown>]>([
    ['wrapped', {}],
    ['filling its box', { fit: 'fill', align: 'center' }],
    ['in a corner', { position: 'bottom-right', align: 'auto' }],
    ['styled', { runs: RUNS }],
    ['justified', { align: 'justify' }],
    ['in capitals', { uppercase: true }],
    [
      'turned',
      { placement: { x: 0.2, y: 0.1, width: 0.5, height: 0.6, rotation: 30 } },
    ],
    [
      'mirrored',
      {
        placement: {
          x: 0.2,
          y: 0.1,
          width: 0.5,
          height: 0.6,
          rotation: 10,
          flipX: true,
        },
      },
    ],
    ['down', { orientation: 'vertical' }],
    ['down, styled', { orientation: 'vertical', runs: RUNS }],
    ['in two columns', { areaColumns: 2, size: 5 }],
    [
      'threaded',
      {
        size: 6,
        placement: { x: 0.05, y: 0.05, width: 0.3, height: 0.2, rotation: 0 },
        frames: [{ x: 0.5, y: 0.2, width: 0.4, height: 0.6, rotation: 20 }],
      },
    ],
    ['arched', { fit: 'fill', warp: 'arc', warpBend: 40 }],
  ])('%s', (_, more) => {
    const { letters } = made({ text: HELLO, ...more });
    expect(letters.length).toBe(HELLO.length);
    const seen = holds(letters, HELLO, 'runs' in more);
    expect(seen).toBeGreaterThan(40);
    // Every place has a caret, in the order they are read.
    for (let i = 0; i <= letters.length; i++)
      expect(letters.caret(i)).toBeTruthy();
    expect(
      letters.rows.every(
        (row, i) => row.from === (letters.rows[i - 1]?.to ?? 0),
      ),
    ).toBe(true);
  });

  it('on a path', () => {
    const words = 'along the way';
    const { letters } = made({
      text: words,
      path: WAVE,
      size: 8,
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    });
    expect(holds(letters, words)).toBe(words.length);
  });

  it('match what is drawn', () => {
    const { letters, plan } = made({ text: HELLO, runs: RUNS });
    for (const piece of plan.pieces ?? []) {
      const found = Array.from(HELLO).findIndex((_, i) => {
        const box = letters.letter(i);
        return (
          box &&
          HELLO.startsWith(piece.text, i) &&
          Math.abs(box[3][0] - (piece.x + plan.cx)) < 1e-6
        );
      });
      expect(found, piece.text).toBeGreaterThanOrEqual(0);
    }
  });

  it('of a letter shown as two', () => {
    const { letters } = made({ text: 'aßb', uppercase: true });
    const [a, b, c] = [0, 1, 2].map(
      (i) => letters.letter(i) as [number, number][],
    );
    expect(b[0][0]).toBeCloseTo(a[1][0], 6);
    expect(b[1][0] - b[0][0]).toBeCloseTo(50, 6);
    expect(c[0][0]).toBeCloseTo(b[1][0], 6);
  });

  it('of nothing', () => {
    for (const nothing of ['', '  ']) {
      const { letters } = made({ text: nothing });
      expect(letters.length).toBe(nothing.length);
      const [top, bottom] = letters.caret(0) ?? [];
      expect(top?.[0]).toBeCloseTo(100, 6);
      expect((bottom?.[1] ?? 0) - (top?.[1] ?? 0)).toBeCloseTo(50, 6);
    }
    const { letters } = made({ text: '', align: 'center' });
    expect(letters.caret(0)?.[0][0]).toBeCloseTo(500, 6);
  });

  it('go up and down by rows, keeping their way', () => {
    const { letters } = made({ text: 'aaaaaa\nbb\ncccccc' });
    const down = letters.across(5, 1);
    expect(down.index).toBe(9);
    const on = letters.across(down.index, 1, down.before, down.goal);
    expect(on.index).toBe(15);
    expect(letters.across(on.index, 1).index).toBe(16);
    expect(letters.across(3, -1).index).toBe(0);
    const columns = made({
      text: 'aaaaaa\nbb\ncccccc',
      orientation: 'vertical',
      upright: true,
      // Room for six letters down it.
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.7, rotation: 0 },
    }).letters;
    expect(columns.across(5, 1).index).toBe(9);
  });

  it('have two carets where a line breaks by itself', () => {
    const { letters } = made({
      text: 'aaaa bbbb',
      placement: { x: 0.1, y: 0.1, width: 0.15, height: 0.5, rotation: 0 },
    });
    expect(letters.rows.map(({ from, to }) => [from, to])).toEqual([
      [0, 5],
      [5, 9],
    ]);
    const after = letters.caret(5);
    const before = letters.caret(5, true);
    expect(after?.[0][0]).toBeCloseTo(100, 6);
    expect(before?.[0][0]).toBeGreaterThan(190);
    expect(before?.[0][1]).toBeLessThan(after?.[0][1] ?? 0);
  });

  it('take a shape for each row picked', () => {
    const { letters } = made({ text: 'aaaa\nbbbb' });
    expect(letters.shapes(1, 3)).toHaveLength(1);
    expect(letters.shapes(1, 7)).toHaveLength(2);
    expect(letters.shapes(2, 2)).toHaveLength(0);
  });
});
