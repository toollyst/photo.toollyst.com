import { describe, expect, it } from 'vitest';

import { polylineOf } from '../../src/core/path-walk';
// The layers' index hands the wrap its kinds.
import '../../src/layers';
import { flowSlots, spanInside } from '../../src/layers/text/flow';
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
