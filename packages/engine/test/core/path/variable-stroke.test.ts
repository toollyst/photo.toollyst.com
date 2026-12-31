import { describe, expect, it } from 'vitest';

import {
  isVariableWidth,
  variableStroke,
  widthAt,
} from '../../../src/core/path/variable-stroke';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';

/** How many times the pieces wind around `point` (nonzero: covered). */
function winding(pieces: PathData, { x, y }: PathXY): number {
  let sum = 0;
  for (const { points } of pieces) {
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      if (a.y <= y) {
        if (b.y > y && (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y) > 0) {
          sum++;
        }
      } else if (
        b.y <= y &&
        (b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y) < 0
      ) {
        sum--;
      }
    });
  }
  return sum;
}

/** The share of a grid over `box` the pieces cover. */
function covered(
  pieces: PathData,
  [x0, y0, x1, y1]: [number, number, number, number],
) {
  let hits = 0;
  let all = 0;
  for (let y = y0 + 0.25; y < y1; y += 0.5) {
    for (let x = x0 + 0.25; x < x1; x += 0.5) {
      all++;
      if (winding(pieces, { x, y }) !== 0) hits++;
    }
  }
  return (hits / all) * (x1 - x0) * (y1 - y0);
}

const LINE: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
  },
];

describe('width profiles', () => {
  it('gives each profile’s share along the line', () => {
    expect(widthAt('uniform', [], 0.3)).toBe(1);
    expect(widthAt('lens', [], 0)).toBeCloseTo(0);
    expect(widthAt('lens', [], 0.5)).toBeCloseTo(1);
    expect(widthAt('taper-end', [], 1)).toBe(0);
    expect(widthAt('taper-start', [], 0)).toBe(0);
    expect(widthAt('pinch', [], 0.5)).toBeCloseTo(0.2);
  });

  it('eases between width points and holds past them', () => {
    const points = [
      { at: 50, width: 300 },
      { at: 0, width: 100 },
    ];
    expect(widthAt('custom', points, 0)).toBe(1);
    expect(widthAt('custom', points, 0.25)).toBeCloseTo(2);
    expect(widthAt('custom', points, 0.9)).toBe(3);
    expect(widthAt('custom', [], 0.5)).toBe(1);
    expect(isVariableWidth('custom', [{ at: 10, width: 100 }])).toBe(false);
    expect(isVariableWidth('custom', points)).toBe(true);
    expect(isVariableWidth('uniform', points)).toBe(false);
  });
});

describe('a stroke of changing width', () => {
  it('covers what a stroke of one width covers, and its caps', () => {
    const box: [number, number, number, number] = [-10, -10, 110, 10];
    const flat = variableStroke(LINE, 10, () => 1);
    expect(covered(flat, box)).toBeCloseTo(1000, -1);
    const round = variableStroke(LINE, 10, () => 1, 'round');
    expect(covered(round, box)).toBeCloseTo(1000 + Math.PI * 25, -1);
    const square = variableStroke(LINE, 10, () => 1, 'square');
    expect(covered(square, box)).toBeCloseTo(1100, -1);
  });

  it('follows the profile: a lens is 2/π of the full stroke', () => {
    const made = variableStroke(LINE, 10, (t) => widthAt('lens', [], t));
    expect(covered(made, [-10, -10, 110, 10]) / 1000).toBeCloseTo(
      2 / Math.PI,
      1,
    );
    expect(winding(made, { x: 50, y: 4.5 })).not.toBe(0);
    expect(winding(made, { x: 2, y: 4.5 })).toBe(0);
  });

  it('leaves no hole where it turns tighter than it is wide', () => {
    // A U-turn of radius 5 drawn 20 wide: its middle is covered.
    const turn: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0, out: { x: 52.76, y: 0 } },
          { x: 50, y: 10, in: { x: 52.76, y: 10 } },
          { x: 0, y: 10 },
        ],
      },
    ];
    const made = variableStroke(turn, 20, () => 1);
    for (const point of [
      { x: 50, y: 5 },
      { x: 52, y: 5 },
      { x: 45, y: 5 },
      { x: 59, y: 5 },
    ]) {
      expect(winding(made, point), `${point.x},${point.y}`).not.toBe(0);
    }
    // Every piece winds the same way.
    const signs = new Set(
      made.map(({ points }) =>
        Math.sign(
          points.reduce((sum, a, i) => {
            const b = points[(i + 1) % points.length];
            return sum + a.x * b.y - b.x * a.y;
          }, 0),
        ),
      ),
    );
    expect([...signs]).toEqual([1]);
  });

  it('has no gap on the outside of a gentle curve, however wide', () => {
    // A circle's part of radius 400, 300 wide: each step turns by a third of a degree.
    const arc = (t: number) => ({ x: 400 * Math.cos(t), y: 400 * Math.sin(t) });
    const k = 400 * 0.5522847;
    const made = variableStroke(
      [
        {
          closed: false,
          points: [
            { ...arc(0), out: { x: 400, y: k } },
            { ...arc(Math.PI / 2), in: { x: k, y: 400 } },
          ],
        },
      ],
      300,
      () => 1,
    );
    let gaps = 0;
    for (let i = 1; i < 2000; i++) {
      const angle = ((i + 0.37) / 2001) * (Math.PI / 2);
      const at = { x: 545 * Math.cos(angle), y: 545 * Math.sin(angle) };
      if (winding(made, at) === 0) gaps++;
    }
    expect(gaps).toBe(0);
  });

  it('rounds the outside of a corner, closed lines included', () => {
    const square: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
      },
    ];
    const made = variableStroke(square, 10, () => 1);
    // Just outside each corner, on the diagonal: inside the rounded wedge.
    expect(winding(made, { x: -3, y: -3 })).not.toBe(0);
    expect(winding(made, { x: 103, y: 103 })).not.toBe(0);
    expect(winding(made, { x: -4.5, y: -4.5 })).toBe(0);
    expect(winding(made, { x: 50, y: 50 })).toBe(0);
  });
});
