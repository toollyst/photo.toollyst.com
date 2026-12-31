import { describe, expect, it } from 'vitest';

import { type Measurer, planText } from '../../src/layers/text/plan';

/* Letter spacing comes after a line's last letter too; it is the ink that lines up. */

const IMAGE = { width: 1000, height: 500 };

/** Every letter half its size wide, its style's spacing after it, as a canvas measures. */
const measured = (props: Record<string, unknown>): Measurer =>
  Object.assign(
    (px: number) => ({
      measureText: (text: string) => ({
        width:
          Array.from(text).length *
          px *
          (0.5 + Number(props.letterSpacing ?? 0) / 100),
      }),
    }),
    {
      baseline: (px: number) => px * 0.8,
      styled: (style: Record<string, unknown>) => measured(style),
    },
  );

/** 50 px letters with 10 px after each, in a box from 400 left of its middle to 400 right. */
const PX = 50;
const SPACING = 10;
const text = (more: Record<string, unknown>) => ({
  text: 'HH HHH',
  font: 'sans',
  weight: 400,
  size: 10,
  color: '#ff0000',
  uppercase: false,
  align: 'left',
  lineHeight: 1.2,
  letterSpacing: 20,
  position: 'free',
  placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 0 },
  fit: 'wrap',
  margin: 5,
  background: 'transparent',
  repeat: false,
  ...more,
});

/** Each line's first and last ink across the plan. */
const inkOf = (more: Record<string, unknown>) => {
  const props = text(more);
  const plan = planText(props, IMAGE, measured(props));
  if (!plan) throw new Error('no plan');
  return plan.rows.map((row) => {
    const parts = row.parts.filter((part) => part.text.trim());
    const last = parts[parts.length - 1];
    const own = plan.styles?.[last.s ?? 0];
    const spacing = own
      ? (own.px * Number(own.props.letterSpacing)) / 100
      : (PX * Number(props.letterSpacing)) / 100;
    return [
      row.x + parts[0].at,
      row.x + last.at + last.width - spacing,
    ] as const;
  });
};

/** One letter of its own look makes it styled text. */
const styled = { runs: [{ start: 0, end: 1, color: '#0000ff' }] };

describe.each([
  ['plain', {}],
  ['styled', styled],
])('letter spacing at the end of a wrapped line (%s)', (_, more) => {
  it('is not between the ink and the right margin', () => {
    const [[, right]] = inkOf({ ...more, align: 'right' });
    expect(right).toBeCloseTo(400, 6);
  });

  it('leaves the ink in the middle', () => {
    const [[left, right]] = inkOf({ ...more, align: 'center' });
    expect(left + right).toBeCloseTo(0, 6);
    expect(right - left).toBeCloseTo(6 * 35 - SPACING, 6);
  });

  it('changes nothing on the left, nor without spacing', () => {
    expect(inkOf({ ...more, align: 'left' })[0][0]).toBeCloseTo(-400, 6);
    const [[, right]] = inkOf({ ...more, align: 'right', letterSpacing: 0 });
    expect(right).toBeCloseTo(400, 6);
  });
});

it('a justified line runs from margin to margin', () => {
  const lines = inkOf({
    text: 'HHHH HHHH HHHH HHHH HHHH HHHH',
    align: 'justify',
  });
  expect(lines.length).toBeGreaterThan(1);
  expect(lines[0][0]).toBeCloseTo(-400, 6);
  expect(lines[0][1]).toBeCloseTo(400, 6);
});

it('each line by its own last letter, when their spacing differs', () => {
  const lines = inkOf({
    text: 'HH\nHH',
    align: 'right',
    runs: [{ start: 3, end: 5, letterSpacing: 60 }],
  });
  for (const [, right] of lines) expect(right).toBeCloseTo(400, 6);
});

it('text at a corner or an edge of the photo ends at its margin', () => {
  const props = text({ position: 'bottom-right', align: 'auto' });
  const plan = planText(props, IMAGE, measured(props));
  const [row] = plan?.rows ?? [];
  const last = row.parts[0];
  expect(row.x + last.width - SPACING).toBeCloseTo(1000 - 25, 6);
  expect(plan?.px).toBe(PX);
});
