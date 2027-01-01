import { describe, expect, test } from 'vitest';

import { lettersOf } from '../../src/layers/text/letters';
import { type Measurer, planText } from '../../src/layers/text/plan';
import { text as spec } from '../../src/layers/text/spec';
import { defaultsOf } from '../../src/schema';

/*
 * Text that runs from the right or joins, laid out by a measure of its
 * own: every letter half its size wide, marks and joiners nothing.
 */

const IMAGE = { width: 1000, height: 1000 };
const measure: Measurer = (px) => ({
  measureText: (text) => ({
    width:
      (Array.from(text).filter((letter) => !/[\p{M}\p{Cf}]/u.test(letter))
        .length *
        px) /
      2,
  }),
});

/** Letters 100 px tall, 50 wide, in a box 800 wide whose left is at 100. */
const laid = (text: string, values: Record<string, unknown> = {}) => {
  const props: Record<string, unknown> = {
    ...defaultsOf(spec.props),
    text,
    position: 'free',
    fit: 'wrap',
    size: 10,
    placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
    ...values,
  };
  const plan = planText(props, IMAGE, measure);
  if (!plan) throw new Error('no plan');
  return { plan, letters: lettersOf(props, plan, measure) };
};
/** Its pieces from the left: the words, and where each starts in the picture. */
const pieces = (plan: ReturnType<typeof laid>['plan']) =>
  (plan.pieces ?? [])
    .map(({ text, x, rtl }) => [text, Math.round(x + plan.cx), !!rtl] as const)
    .sort(([, a], [, b]) => a - b);

describe('a line from the right', () => {
  test('its words stand from the right, numbers and Latin in it from the left', () => {
    const { plan } = laid('אב 12 גד');
    expect(pieces(plan)).toEqual([
      ['גד', 500, true],
      ['12', 650, false],
      ['אב', 800, true],
    ]);
  });

  test('what it is told goes before what it begins with', () => {
    expect(pieces(laid('אב cd', { direction: 'ltr' }).plan)).toEqual([
      ['אב', 100, true],
      ['cd', 250, false],
    ]);
    expect(pieces(laid('ab cd', { direction: 'rtl' }).plan)[1]).toEqual([
      'cd',
      800,
      false,
    ]);
  });

  test('Left, Center and Right are where they say; the indent is on the side it starts from', () => {
    const at = (values: Record<string, unknown>) =>
      pieces(laid('אב', values).plan)[0][1];
    expect(at({ align: 'left' })).toBe(100);
    expect(at({ align: 'center' })).toBe(450);
    expect(at({ align: 'right' })).toBe(800);
    expect(at({ runs: [{ start: 0, end: 2, indentLeft: 100 }] })).toBe(700);
  });
});

describe('a caret in it', () => {
  test('goes to the left as the text is read, and is where a press puts it', () => {
    const { letters } = laid('אבג');
    const xs = [0, 1, 2, 3].map((i) =>
      Math.round(letters.caret(i)?.[0][0] ?? 0),
    );
    expect(xs).toEqual([900, 850, 800, 750]);
    const y = letters.caret(0)?.[0][1] ?? 0;
    expect(letters.at(890, y + 50).index).toBe(0);
    expect(letters.at(860, y + 50).index).toBe(1);
    expect(letters.at(700, y + 50).index).toBe(3);
    expect(letters.letterAt(875, y + 50)).toBe(0);
    expect(letters.letter(2)?.map(([x]) => Math.round(x))).toEqual([
      750, 800, 800, 750,
    ]);
  });

  test('letters picked across a turn of the line show as the stretches they are in', () => {
    const { letters } = laid('אב cd');
    // ב and c: the last Hebrew letter on the right, the first Latin one on the left.
    const shapes = letters
      .shapes(1, 4)
      .map((shape) => shape.map(([x]) => Math.round(x)))
      .map((xs) => [Math.min(...xs), Math.max(...xs)]);
    expect(shapes).toEqual([
      [650, 700],
      [750, 850],
    ]);
  });
});

describe('Arabic', () => {
  test('keeps its joined shapes where its color changes', () => {
    const { plan } = laid('بتث', {
      runs: [{ start: 1, end: 2, color: '#ff0000' }],
    });
    expect(pieces(plan).map(([text]) => text)).toEqual([
      '\u200dث',
      '\u200dت\u200d',
      'ب\u200d',
    ]);
  });

  test('a justified line is drawn longer where it joins and reaches both edges', () => {
    const { plan, letters } = laid('بتث بتث بتث بتث بتث', { align: 'justify' });
    const first = pieces(plan).filter(([text]) => text.includes('ـ'));
    expect(first.length).toBeGreaterThan(0);
    const [row] = plan.rows;
    const reach = row.parts.reduce(
      (far, { at, width }) => Math.max(far, at + width),
      0,
    );
    expect(Math.round(reach)).toBe(800);
    // What it is longer by is no letter of the text.
    expect(letters.rows[0]).toMatchObject({ from: 0, to: 16 });
    expect(
      pieces(
        laid('بتث بتث بتث بتث بتث', { align: 'justify', kashida: false }).plan,
      ).some(([text]) => text.includes('ـ')),
    ).toBe(false);
  });

  test('on a path it runs from the path’s end, each letter in its joined shape', () => {
    const { plan } = laid('بت', {
      fit: 'fill',
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0.5 },
            { x: 1, y: 0.5 },
          ],
        },
      ],
    });
    expect(pieces(plan)).toEqual([
      ['\u200dت', 800, true],
      ['ب\u200d', 850, true],
    ]);
  });
});

test('a cluster is in the style it starts in, and no line breaks within one', () => {
  const { plan } = laid('क्षे', {
    runs: [{ start: 1, end: 3, color: '#ff0000' }],
  });
  expect(pieces(plan).map(([text]) => text)).toEqual(['क्षे']);
});
