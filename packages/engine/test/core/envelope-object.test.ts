import { describe, expect, it } from 'vitest';
import type { PathData } from '../../src/core/path/vector-path';
import { envelopeMap, outlineMap } from '../../src/core/place/envelope';

const square: PathData = [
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

/** An arch: a flat bottom, a top bulging up to y = −0.5 in the middle. */
const arch: PathData = [
  {
    closed: true,
    points: [
      { x: 0, y: 0, out: { x: 0.3, y: -0.66 } },
      { x: 1, y: 0, in: { x: 0.7, y: -0.66 } },
      { x: 1, y: 1 },
      { x: 0, y: 1 },
    ],
  },
];

const close = (got: [number, number] | undefined, want: number[], by = 0.02) =>
  !!got && Math.abs(got[0] - want[0]) < by && Math.abs(got[1] - want[1]) < by;

describe('Make with Top Object', () => {
  it('a box bent into its own square stays as it is', () => {
    const map = outlineMap(square);
    for (const [s, t] of [
      [0, 0],
      [0.3, 0.7],
      [1, 1],
      [0.5, 0.5],
    ]) {
      expect(close(map?.(s, t), [s, t], 1e-6)).toBe(true);
    }
  });

  it('the box’s top runs along the outline’s top, the corners at its corners', () => {
    const map = envelopeMap({ outline: arch }, 1);
    expect(close(map?.(0, 0), [0, 0])).toBe(true);
    expect(close(map?.(1, 1), [1, 1])).toBe(true);
    // The middle of the top edge goes up into the arch.
    expect(map?.(0.5, 0)[1]).toBeLessThan(-0.4);
    // The bottom stays flat.
    expect(close(map?.(0.5, 1), [0.5, 1])).toBe(true);
  });

  it('the same whichever way the outline runs', () => {
    const backwards: PathData = [
      { closed: true, points: [...square[0].points].reverse() },
    ];
    expect(close(outlineMap(backwards)?.(0.25, 0.75), [0.25, 0.75])).toBe(true);
  });

  it('two boxes in one envelope bend as one', () => {
    const whole = outlineMap(arch);
    // The left half of the envelope's box, as its own box.
    const half = outlineMap(arch, {
      columns: 2,
      rows: 2,
      points: [0, 0, 0.5, 0, 0, 1, 0.5, 1],
    });
    // Its top right corner is the envelope's top middle, in its own units.
    const [x, y] = whole?.(0.5, 0) ?? [0, 0];
    expect(close(half?.(1, 0), [x / 0.5, y])).toBe(true);
  });

  it('needs a closed outline', () => {
    expect(outlineMap([{ closed: false, points: square[0].points }])).toBe(
      null,
    );
  });
});

describe('Make with Top Object into an ellipse', () => {
  // A circle as four arcs, its anchors at its top, right, bottom and left.
  const k = 0.5523 * 0.5;
  const circle: PathData = [
    {
      closed: true,
      points: [
        { x: 0.5, y: 0, in: { x: 0.5 - k, y: 0 }, out: { x: 0.5 + k, y: 0 } },
        { x: 1, y: 0.5, in: { x: 1, y: 0.5 - k }, out: { x: 1, y: 0.5 + k } },
        { x: 0.5, y: 1, in: { x: 0.5 + k, y: 1 }, out: { x: 0.5 - k, y: 1 } },
        { x: 0, y: 0.5, in: { x: 0, y: 0.5 + k }, out: { x: 0, y: 0.5 - k } },
      ],
    },
  ];

  it('the box’s corners at its diagonals, the top edge’s middle at its top', () => {
    const map = outlineMap(circle);
    const d = 0.5 - Math.SQRT1_2 * 0.5;
    expect(close(map?.(0, 0), [d, d], 0.03)).toBe(true);
    expect(close(map?.(0.5, 0), [0.5, 0], 0.03)).toBe(true);
    expect(close(map?.(0.5, 0.5), [0.5, 0.5], 0.03)).toBe(true);
  });
});
