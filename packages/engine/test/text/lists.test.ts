import { describe, expect, test } from 'vitest';

import { listMarks, numbered } from '../../src/core/text/lists';
import { lettersOf } from '../../src/layers/text/letters';
import { type Measurer, planText } from '../../src/layers/text/plan';
import { text as spec } from '../../src/layers/text/spec';
import { defaultsOf } from '../../src/schema';

describe('a list’s numbers', () => {
  test('are written as its first one is', () => {
    expect(numbered(3, '1.')).toBe('3.');
    expect(numbered(3, '(1)')).toBe('(3)');
    expect(numbered(3, '01')).toBe('03');
    expect(numbered(28, 'a)')).toBe('ab)');
    expect(numbered(4, 'I.')).toBe('IV.');
    expect(numbered(1994, 'i.')).toBe('mcmxciv.');
    expect(numbered(3, '가.')).toBe('다.');
    expect(numbered(15, '가.')).toBe('15.');
    expect(numbered(21, '①')).toBe('㉑');
    expect(numbered(2, '제1장')).toBe('제2장');
  });

  test('are counted from the paragraphs, each level by itself', () => {
    const number = { list: 'number' } as const;
    expect(
      listMarks([
        number,
        { ...number, listLevel: 1 },
        { ...number, listLevel: 1 },
        number,
        { ...number, listLevel: 1 },
        {},
        number,
        { ...number, listFrom: 7 },
        { ...number, listFrom: 7 },
        number,
      ]),
    ).toEqual(['1.', 'a.', 'b.', '2.', 'a.', null, '1.', '7.', '8.', '9.']);
  });

  test('go on past a bullet within', () => {
    expect(
      listMarks([
        { list: 'number' },
        { list: 'bullet', listLevel: 1 },
        { list: 'number' },
        { list: 'bullet', listMark: '→' },
      ]),
    ).toEqual(['1.', '–', '2.', '→']);
  });
});

/* Laid out: every letter half its size wide, 100 px tall in a box from 0 to 1000. */
const measure: Measurer = (px) => ({
  measureText: (text) => ({ width: (Array.from(text).length * px) / 2 }),
});
const laid = (text: string, runs: object[], more: object = {}) => {
  const props: Record<string, unknown> = {
    ...defaultsOf(spec.props),
    text,
    runs,
    position: 'free',
    fit: 'wrap',
    size: 10,
    placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    ...more,
  };
  const plan = planText(props, { width: 1000, height: 1000 }, measure);
  if (!plan) throw new Error('no plan');
  return {
    letters: lettersOf(props, plan, measure),
    pieces: (plan.pieces ?? []).map(({ text, x }) => [
      text,
      Math.round(x + plan.cx),
    ]),
  };
};

describe('a list laid out', () => {
  test('its marks stand before its letters, which are all as far in', () => {
    const { pieces } = laid('ab\ncd', [{ start: 0, end: 5, list: 'number' }]);
    expect(pieces).toEqual([
      ['1.', 0],
      ['ab', 150],
      ['2.', 0],
      ['cd', 150],
    ]);
    const within = laid('ab\ncd', [
      { start: 0, end: 3, list: 'bullet' },
      { start: 3, end: 5, list: 'bullet', listLevel: 1 },
    ]);
    expect(within.pieces).toEqual([
      ['•', 50],
      ['ab', 150],
      ['–', 200],
      ['cd', 300],
    ]);
  });

  test('a mark is no letter: the caret starts after it, in an item with nothing in it too', () => {
    const { letters, pieces } = laid('ab\n', [
      { start: 0, end: 3, list: 'number' },
    ]);
    expect(pieces.at(-1)).toEqual(['2.', 0]);
    expect(Math.round(letters.caret(0)?.[0][0] ?? 0)).toBe(150);
    expect(Math.round(letters.caret(3)?.[0][0] ?? 0)).toBe(150);
    expect(letters.rows.map(({ from, to }) => [from, to])).toEqual([
      [0, 3],
      [3, 3],
    ]);
  });

  test('from the right, its marks are on the right', () => {
    const { pieces, letters } = laid('אב', [
      { start: 0, end: 2, list: 'number' },
    ]);
    expect(pieces).toEqual([
      ['1.', 900],
      ['אב', 750],
    ]);
    expect(Math.round(letters.caret(0)?.[0][0] ?? 0)).toBe(850);
  });
});
