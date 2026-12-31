import { describe, expect, it } from 'vitest';

import { polylineOf } from '../../src/core/path/path-walk';
import { getLayerSpec } from '../../src/layers';
import { normalizeValue } from '../../src/schema';
// The layers' index hands the wrap its kinds.
import '../../src/layers';
import {
  areaCells,
  flowSlots,
  isFlowed,
  spanInside,
} from '../../src/layers/text/flow';
import { type Measurer, planText } from '../../src/layers/text/plan';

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

/** Wrapped text in an 800 × 250 box at 50 px: four lines of 60 px fit. */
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

/** A triangle pointing up, filling its box. */
const TRIANGLE = [
  {
    closed: true,
    points: [
      { x: 0.5, y: 0 },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  },
];

const WORDS = Array.from({ length: 40 }, () => 'HHHH').join(' ');

describe('spanInside', () => {
  it('finds the room inside a shape all the way down a line', () => {
    const triangle = polylineOf(
      {
        closed: true,
        points: [
          { x: 0, y: -100 },
          { x: 100, y: 100 },
          { x: -100, y: 100 },
        ],
      },
      (p) => p,
    );
    if (!triangle) throw new Error('no outline');
    // At the top of a line from 0 to 50 down, the triangle is ±50 wide.
    const span = spanInside([triangle], 0, 50);
    expect(span?.[0]).toBeCloseTo(-50, 0);
    expect(span?.[1]).toBeCloseTo(50, 0);
    expect(spanInside([triangle], 0, 50, 10)?.[0]).toBeCloseTo(-40, 0);
    expect(spanInside([triangle], -150, -120)).toBeNull();
  });
});

describe('flowSlots', () => {
  it('gives lines inside a shape, wider further down', () => {
    const frame = { cx: 0, cy: 0, width: 800, height: 250, angle: 0 };
    const slots = flowSlots([frame], TRIANGLE, {
      pitch: 60,
      pad: 0,
      least: 50,
    });
    expect(slots.length).toBeGreaterThan(1);
    for (let k = 1; k < slots.length; k++) {
      expect(slots[k].width).toBeGreaterThan(slots[k - 1].width);
    }
    const plain = flowSlots([frame, frame], [], {
      pitch: 60,
      pad: 0,
      least: 50,
    });
    expect(plain.map((slot) => slot.frame)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
  });
});

describe('text wrap', () => {
  const frame = { cx: 0, cy: 0, width: 800, height: 250, angle: 0 };
  const square = (half: number, tall: number) => {
    const line = polylineOf(
      {
        closed: true,
        points: [
          { x: -half, y: -tall },
          { x: half, y: -tall },
          { x: half, y: tall },
          { x: -half, y: tall },
        ],
      },
      (p) => p,
    );
    if (!line) throw new Error('no outline');
    return line;
  };

  it('takes a wrapping layer out of each line it reaches, the line going on beyond it', () => {
    const slots = flowSlots([frame], [], { pitch: 60, pad: 0, least: 50 }, [
      { lines: [square(100, 50)], offset: 10, invert: false },
    ]);
    // Above it a whole line; then each line in two, 10 px off its sides.
    expect(slots.map((slot) => [slot.x, slot.width])).toEqual([
      [-400, 800],
      [-400, 290],
      [110, 290],
      [-400, 290],
      [110, 290],
      [-400, 290],
      [110, 290],
    ]);
    // Inside it instead, 10 px in.
    const inside = flowSlots([frame], [], { pitch: 60, pad: 0, least: 50 }, [
      { lines: [square(100, 130)], offset: 10, invert: true },
    ]);
    expect(inside.length).toBe(4);
    for (const slot of inside) {
      expect(slot.x).toBeCloseTo(-90);
      expect(slot.width).toBeCloseTo(180);
    }
  });

  it('flows text around a shape above it', () => {
    const made = planText(
      text({
        text: WORDS,
        wrapAround: [
          {
            kind: 'shape',
            props: {
              shape: 'ellipse',
              placement: {
                x: 0.4,
                y: 0.2,
                width: 0.2,
                height: 0.3,
                rotation: 0,
              },
            },
            offset: 1,
            invert: false,
          },
        ],
      }),
      IMAGE,
      measure,
    );
    if (!made?.pieces) throw new Error('no pieces');
    // The ellipse is ±100 px across the box's middle and ±75 down.
    const middle = made.pieces.filter((piece) => {
      const top = piece.y - 40;
      return top < 20 && top + 60 > -20;
    });
    expect(middle.length).toBeGreaterThan(0);
    for (const piece of middle) {
      const width = (Array.from(piece.text).length * 50) / 2;
      expect(piece.x + width <= -95 || piece.x >= 95).toBe(true);
    }
    expect(middle.some((piece) => piece.x >= 95)).toBe(true);
  });
});

describe('a word too long for a part of a line', () => {
  /** A box round which a line has 100 px (four letters) before it, and `after` past it. */
  const round = (words: string, after: number, more = {}) =>
    planText(
      text({
        text: words,
        wrapAround: [
          {
            kind: 'shape',
            props: {
              shape: 'rect',
              placement: {
                x: 0.2,
                y: 0,
                width: 0.7 - after / 1000,
                height: 0.3,
                rotation: 0,
              },
            },
            offset: 0,
            invert: false,
          },
        ],
        ...more,
      }),
      IMAGE,
      measure,
    );
  const rowsOf = (made: ReturnType<typeof planText>) =>
    made?.rows?.map(({ parts }) =>
      parts
        .map((part) => part.text)
        .join('')
        .trim(),
    );

  it('goes on to the next part it fits, a short one stays', () => {
    const made = round('of something in here', 250);
    expect(rowsOf(made)).toEqual(['of', 'something', 'in', 'here']);
    expect(made?.broken).toBe(false);
    expect(made?.hidden).toBe(0);
  });

  it('goes under what it is round when no part beside it is long enough', () => {
    const made = round('of something in here', 100);
    expect(rowsOf(made)).toEqual(['of', 'something in here']);
    expect(made?.pieces?.[1].y).toBeGreaterThan(made?.pieces?.[0].y ?? 0);
  });

  it('does so by the Every-line Composer too', () => {
    const made = round('of something in here', 100, { composer: 'every-line' });
    expect(rowsOf(made)?.join(' ')).toBe('of something in here');
    expect(made?.broken).toBe(false);
  });

  it('goes on past the bottom of a box, as it did before it went round anything', () => {
    const made = round('one two three four five six seven eight nine', 100, {
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.12, rotation: 0 },
    });
    expect(made?.hidden).toBe(0);
    expect(rowsOf(made)?.join(' ')).toBe(
      'one two three four five six seven eight nine',
    );
    // Its columns have an end, and only inside a layer there is one.
    const two = round('one two three four five six seven eight nine', 100, {
      placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.12, rotation: 0 },
      areaColumns: 2,
    });
    expect(two?.hidden).toBeGreaterThan(0);
  });

  it('breaks where it is when nothing in the box is long enough, each part as long as its own line', () => {
    const long = 'abcdefghijklmnopqrstuvwxyzabcdefghijkl';
    const rows = rowsOf(round(long, 250));
    expect(rows?.join('')).toBe(long);
    expect(rows?.[0]).toBe('abcd');
    // Then the part past the box, then as the rest finds a line it fits.
    expect(rows?.[1]).toBe('efghijklmn');
    expect(rows).toHaveLength(3);
  });
});

describe('area type and threaded text', () => {
  it('runs lines inside its shape, overset letters counted', () => {
    const made = planText(
      text({ text: WORDS, areaPath: TRIANGLE }),
      IMAGE,
      measure,
    );
    if (!made?.pieces) throw new Error('no pieces');
    expect(made.hidden).toBeGreaterThan(0);
    // Every letter inside the triangle: |x| ≤ the half width at its line.
    for (const piece of made.pieces) {
      const width = (Array.from(piece.text).length * 50) / 2;
      const top = piece.y - 40;
      const half = ((top + 125) / 250) * 400;
      expect(piece.x).toBeGreaterThanOrEqual(-half - 1);
      expect(piece.x + width).toBeLessThanOrEqual(half + 1);
    }
  });

  it('runs on into the next box, turned with it', () => {
    const alone = planText(text({ text: WORDS }), IMAGE, measure);
    const box = planText(
      text({
        text: WORDS,
        frames: [{ x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 90 }],
      }),
      IMAGE,
      measure,
    );
    if (!box?.pieces) throw new Error('no pieces');
    // A plain wrapped box draws past its end; threaded, the rest moves on.
    expect(alone?.pieces).toBeNull();
    const second = box.pieces.filter((piece) => piece.m[1] > 0.5);
    expect(second.length).toBeGreaterThan(0);
    expect(box.pieces.length).toBeGreaterThan(second.length);
    expect(
      planText(
        text({
          text: 'HH',
          frames: [{ x: 0, y: 0, width: 1, height: 1, rotation: 0 }],
        }),
        IMAGE,
        measure,
      )?.hidden,
    ).toBe(0);
  });
});

describe('a story', () => {
  it('keeps a long story whole, as a layer holds it, to run through its boxes', () => {
    const spec = getLayerSpec('text')?.props.text;
    if (!spec) throw new Error('no text prop');
    // A flyer's or a page's worth of words, not a caption's.
    const story = 'The harbour wakes. '.repeat(400);
    expect(normalizeValue(spec, story)).toBe(story);
    const ran = planText(
      text({
        text: story.slice(0, 400),
        frames: [{ x: 0.5, y: 0, width: 0.5, height: 1, rotation: 0 }],
      }),
      IMAGE,
      measure,
    );
    if (!ran?.pieces) throw new Error('no pieces');
    // Past its own box (125 below its middle), it goes on into the next.
    expect(ran.pieces.some((piece) => piece.y > 130)).toBe(true);
  });
});

describe('paragraphs in area type', () => {
  const NEXT = [{ x: 0.5, y: 0.5, width: 0.4, height: 0.4, rotation: 0 }];
  const tops = (props: Record<string, unknown>) => {
    const made = planText(text({ frames: NEXT, ...props }), IMAGE, measure);
    if (!made?.pieces) throw new Error('no pieces');
    return made.pieces.map((piece) => piece.y);
  };

  it('keeps the space before and after a paragraph, as a box of plain lines does', () => {
    // 50 px letters, lines 60 apart.
    const [a, b] = tops({ text: 'AA\nBB' });
    expect(b - a).toBeCloseTo(60);
    // Space before the second paragraph: its size (50 px) more.
    const [c, d] = tops({
      text: 'AA\nBB',
      runs: [{ start: 3, end: 5, spaceBefore: 100 }],
    });
    expect(d - c).toBeCloseTo(110);
  });

  it('gives a bigger paragraph a taller line, the next one after it', () => {
    // The middle paragraph twice the size: 120 for its line.
    const [a, b, c] = tops({
      text: 'AA\nBB\nCC',
      runs: [{ start: 3, end: 5, scale: 200 }],
    });
    expect(c - a).toBeCloseTo(60 + 120);
    // Its baseline is lower than a plain line's, the letters not over the line above.
    expect(b - a).toBeGreaterThan(60);
  });
});

describe('vertical area type and threaded text', () => {
  it('runs columns right to left, each inside its shape', () => {
    const frame = { cx: 0, cy: 0, width: 800, height: 250, angle: 0 };
    const slots = flowSlots([frame], TRIANGLE, {
      pitch: 60,
      pad: 0,
      least: 50,
      vertical: true,
    });
    // Columns from the right edge in (those too short there passed over),
    // the longest down the middle.
    for (let k = 1; k < slots.length; k++) {
      expect(slots[k].top).toBeGreaterThan(slots[k - 1].top);
    }
    const lengths = slots.map((slot) => slot.width);
    const middle = slots.findIndex(
      (slot) => slot.top <= 0 && slot.top + 60 > 0,
    );
    expect(Math.max(...lengths)).toBeCloseTo(lengths[middle], 0);

    const made = planText(
      text({ text: WORDS, orientation: 'vertical', areaPath: TRIANGLE }),
      IMAGE,
      measure,
    );
    if (!made?.pieces) throw new Error('no pieces');
    expect(made.hidden).toBeGreaterThan(0);
    // Latin words lie sideways down their column: each column's edges
    // inside the triangle from the word's top, further down wider.
    for (const piece of made.pieces) {
      expect(piece.m).toEqual([0, 1, -1, 0]);
      const middle = piece.x + 40 - 25;
      const half = ((piece.y + 125) / 250) * 400;
      expect(Math.abs(middle) + 25).toBeLessThanOrEqual(half + 1);
      expect(
        piece.y + (Array.from(piece.text).length * 50) / 2,
      ).toBeLessThanOrEqual(125 + 1);
    }
    // The first column is the rightmost.
    const first = made.pieces[0].x;
    expect(made.pieces.every((piece) => piece.x <= first + 1)).toBe(true);
  });

  it('runs on into the next box', () => {
    const box = planText(
      text({
        text: WORDS,
        orientation: 'vertical',
        frames: [{ x: 0.1, y: 0.1, width: 0.8, height: 0.5, rotation: 90 }],
      }),
      IMAGE,
      measure,
    );
    if (!box?.pieces) throw new Error('no pieces');
    const second = box.pieces.filter((piece) => piece.m[1] > 0.5);
    expect(second.length).toBeGreaterThan(0);
    expect(box.pieces.length).toBeGreaterThan(second.length);
  });

  it('cuts its box into rows and columns with gutters, inset all round', () => {
    const box = { cx: 500, cy: 175, width: 800, height: 250, angle: 0 };
    expect(areaCells(box, {}, 50)).toEqual([box]);
    const columns = areaCells(
      box,
      { areaColumns: 2, areaGutter: 100, areaInset: 20 },
      50,
    );
    // 10 px in all round, 50 px between: two 365 px columns.
    expect(columns).toEqual([
      { cx: 292.5, cy: 175, width: 365, height: 230, angle: 0 },
      { cx: 707.5, cy: 175, width: 365, height: 230, angle: 0 },
    ]);
    const grid = { areaColumns: 2, areaRows: 2, areaGutter: 0 };
    const centers = (cells: { cx: number; cy: number }[]) =>
      cells.map(({ cx, cy }) => [cx, cy]);
    // Down each column first, or across each row.
    expect(centers(areaCells(box, grid, 50))).toEqual([
      [300, 112.5],
      [300, 237.5],
      [700, 112.5],
      [700, 237.5],
    ]);
    expect(centers(areaCells(box, { ...grid, areaFlow: 'rows' }, 50))).toEqual([
      [300, 112.5],
      [700, 112.5],
      [300, 237.5],
      [700, 237.5],
    ]);
    // Vertical type's columns right to left.
    expect(
      centers(areaCells(box, { ...grid, orientation: 'vertical' }, 50)),
    ).toEqual([
      [700, 112.5],
      [700, 237.5],
      [300, 112.5],
      [300, 237.5],
    ]);
    // Turned with the box.
    const [first] = areaCells(
      { ...box, angle: Math.PI / 2 },
      { areaColumns: 2, areaGutter: 0 },
      50,
    );
    expect(first.cx).toBeCloseTo(500, 6);
    expect(first.cy).toBeCloseTo(175 - 200, 6);
    // A shape of its own wins: the box is not cut.
    expect(areaCells(box, { areaColumns: 3, areaPath: TRIANGLE }, 50)).toEqual([
      box,
    ]);
  });

  it('runs its lines down one column and on into the next', () => {
    expect(isFlowed(text({ areaColumns: 2 }))).toBe(true);
    expect(isFlowed(text({ areaColumns: 1 }))).toBe(false);
    const made = planText(
      text({ text: WORDS, areaColumns: 2, areaGutter: 100 }),
      IMAGE,
      measure,
    );
    const pieces = made?.pieces ?? [];
    // Set in the whole box (800 px wide, around its middle).
    expect(made?.block).toEqual({ x: -400, y: -125, width: 800, height: 250 });
    const left = pieces.filter((piece) => piece.x < 0);
    const right = pieces.filter((piece) => piece.x >= 0);
    expect(left.length).toBeGreaterThan(0);
    expect(right.length).toBeGreaterThan(0);
    // The second column starts past the gutter, at the top again.
    expect(Math.min(...right.map((piece) => piece.x))).toBeCloseTo(25, 6);
    expect(Math.min(...right.map((piece) => piece.y))).toBe(
      Math.min(...left.map((piece) => piece.y)),
    );
    // No line crosses into the gutter.
    for (const piece of left) {
      expect(
        piece.x + measure(50).measureText(piece.text).width,
      ).toBeLessThanOrEqual(-25 + 1e-6);
    }
  });
});

describe('area type’s align and first baseline', () => {
  /** Each line's baseline (its letters' y), top to bottom, in the 250 px tall box. */
  const baselines = (more: Record<string, unknown>) => [
    ...new Set(
      (planText(text(more), IMAGE, measure)?.pieces ?? []).map(
        (piece) => piece.y,
      ),
    ),
  ];

  it('sets the lines in the middle or at the bottom of the box, or spreads them', () => {
    expect(isFlowed(text({ areaAlign: 'center' }))).toBe(true);
    expect(isFlowed(text({ areaAlign: 'top' }))).toBe(false);
    // A 60 px line from the top: its baseline 40 px down (the ascent).
    expect(baselines({ areaBaselineMin: 0.0001 })).toEqual([-85]);
    // 190 px left under it.
    expect(baselines({ areaAlign: 'center' })).toEqual([10]);
    expect(baselines({ areaAlign: 'bottom' })).toEqual([105]);
    // Three lines, 70 px left: shared between the two gaps.
    expect(baselines({ text: 'HH\nHH\nHH', areaAlign: 'justify' })).toEqual([
      -85, 10, 105,
    ]);
  });

  it('puts the first baseline a capital’s height, the leading or a fixed way down', () => {
    // The stand-in has no ink to measure: a capital 0.7 em, an x 0.5 em.
    expect(baselines({ areaBaseline: 'cap-height' })).toEqual([-90]);
    expect(baselines({ areaBaseline: 'x-height' })).toEqual([-100]);
    expect(baselines({ areaBaseline: 'leading' })).toEqual([-65]);
    expect(baselines({ areaBaseline: 'em-box' })).toEqual([-81]);
    expect(baselines({ areaBaseline: 'fixed' })).toEqual([-125]);
    // Never nearer the top than the least: a whole em here.
    expect(baselines({ areaBaseline: 'fixed', areaBaselineMin: 100 })).toEqual([
      -75,
    ]);
    // The next line keeps the leading below it.
    expect(baselines({ text: 'HH\nHH', areaBaseline: 'leading' })).toEqual([
      -65, -5,
    ]);
  });
});
