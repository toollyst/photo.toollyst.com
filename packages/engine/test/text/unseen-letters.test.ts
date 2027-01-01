import { describe, expect, test } from 'vitest';

import { wrapLines } from '../../src/layers/text/layout';
import { lettersOf } from '../../src/layers/text/letters';
import { type Measurer, planText } from '../../src/layers/text/plan';
import { text as spec } from '../../src/layers/text/spec';
import { defaultsOf } from '../../src/schema';

/* Letters with nothing to see that say how lines break. Each letter seen is 50 px wide, in a box 500 wide. */
const measure: Measurer = (px) => ({
  measureText: (text) => ({
    width: (Array.from(text.replace(/[\u00ad\u200b]/g, '')).length * px) / 2,
  }),
});
const laid = (text: string, more: object = {}) => {
  const props: Record<string, unknown> = {
    ...defaultsOf(spec.props),
    text,
    position: 'free',
    fit: 'wrap',
    size: 10,
    placement: { x: 0, y: 0, width: 0.5, height: 1, rotation: 0 },
    ...more,
  };
  const plan = planText(props, { width: 1000, height: 1000 }, measure);
  if (!plan) throw new Error('no plan');
  return {
    lines: plan.rows.map(({ parts }) => parts.map(({ text }) => text).join('')),
    letters: lettersOf(props, plan, measure),
  };
};
const styled = { runs: [{ start: 0, end: 1, underline: true }] };

describe('a no-break space', () => {
  test('keeps the words beside it on one line, styled or not', () => {
    expect(laid('aaaaaaa 10\u00a0km').lines).toEqual(['aaaaaaa', '10\u00a0km']);
    expect(laid('aaaaaaa 10\u00a0km', styled).lines).toEqual([
      'aaaaaaa',
      '10\u00a0km',
    ]);
    expect(wrapLines(measure(100), ['aaaaaaa 10 km'], 500)).toEqual([
      'aaaaaaa 10',
      'km',
    ]);
  });
});

test('a soft hyphen shows only where a line ends with it', () => {
  expect(laid('aaaa bbbb\u00adcccc').lines).toEqual([
    'aaaa bbbb\u00ad-',
    'cccc',
  ]);
  expect(laid('aaa\u00adbbb').lines).toEqual(['aaa\u00adbbb']);
});

test('a zero-width space lets a line break with nothing to see', () => {
  expect(laid('aaaaaaa\u200bbbbbbb').lines).toEqual([
    'aaaaaaa\u200b',
    'bbbbbb',
  ]);
});

test('a new line in the paragraph is of it: the caret goes to it, a justified line before it isn’t spread', () => {
  const { lines, letters } = laid('aa bb\u2028cc', { align: 'justify' });
  expect(lines).toEqual(['aa bb', 'cc']);
  const at = (index: number) =>
    letters.caret(index)?.[0].map((value) => Math.round(value));
  expect(at(5)?.[0]).toBe(250);
  expect(at(6)?.[0]).toBe(0);
  expect((at(6)?.[1] ?? 0) > (at(5)?.[1] ?? 0)).toBe(true);
});
