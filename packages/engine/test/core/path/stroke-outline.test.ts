import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  cleanOutline,
  type Outline,
  offsetPath,
  outlineStroke,
  outlinesAt,
  type Paper,
  pathfinder,
  shapeBuilder,
  shaperScribble,
  simplifyPath,
  smoothPath,
} from '../../../src/core/path/path-ops';
import {
  type StrokeGeometry,
  strokeLoops,
} from '../../../src/core/path/stroke-outline';
import type { PathData, PathXY } from '../../../src/core/path/vector-path';
import { shapePath } from '../../../src/layers/shape/to-path';
import {
  layerDrawnOutline,
  layerStrokeOutline,
} from '../../../src/vector/outline-stroke';
import { flatten } from '../flatten';

const lib = paper as unknown as Paper;

/** The area a tidy outline fills: its loops' signed areas, holes against. */
function area(path: PathData): number {
  return Math.abs(
    flatten(path).reduce((sum, ring) => {
      let twice = 0;
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        twice += a.x * b.y - b.x * a.y;
      });
      return sum + twice / 2;
    }, 0),
  );
}

const square = (x: number, y: number, size: number): PathData => [
  {
    closed: true,
    points: [
      { x, y },
      { x: x + size, y },
      { x: x + size, y: y + size },
      { x, y: y + size },
    ],
  },
];

const LINE: PathData = [
  {
    closed: false,
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ],
  },
];

/** A circle, from the ellipse shape, in pixels round cx, cy. */
const circle = (cx: number, cy: number, r: number): PathData =>
  shapePath(
    { shape: 'ellipse', points: 5, depth: 50, radius: 0 },
    { width: 2 * r, height: 2 * r },
  ).map(({ closed, points }) => ({
    closed,
    points: points.map((point) => {
      const move = (p: PathXY) => ({
        x: cx - r + p.x * 2 * r,
        y: cy - r + p.y * 2 * r,
      });
      return {
        ...move(point),
        ...(point.in ? { in: move(point.in) } : {}),
        ...(point.out ? { out: move(point.out) } : {}),
      };
    }),
  }));

const stroked = (path: PathData, style: StrokeGeometry) =>
  area(cleanOutline(lib, strokeLoops(path, style)));

describe('a stroke as outlines', () => {
  it('turns corners sharp, round or beveled', () => {
    const box = square(0, 0, 100);
    // 110² − 90².
    expect(stroked(box, { width: 10, join: 'miter' })).toBeCloseTo(4000, 0);
    // Each corner a quarter circle short of the square.
    expect(stroked(box, { width: 10, join: 'round' })).toBeCloseTo(
      4000 - 4 * (25 - (Math.PI * 25) / 4),
      0,
    );
    expect(stroked(box, { width: 10, join: 'bevel' })).toBeCloseTo(3950, 0);
  });

  it('cuts a sharp corner off past its limit', () => {
    const v: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0 },
          { x: 100, y: 10 },
          { x: 0, y: 20 },
        ],
      },
    ];
    const sharp = stroked(v, { width: 4, join: 'miter', miterLimit: 100 });
    const cut = stroked(v, { width: 4, join: 'miter', miterLimit: 2 });
    const beveled = stroked(v, { width: 4, join: 'bevel' });
    expect(sharp).toBeGreaterThan(cut);
    expect(cut).toBeCloseTo(beveled, 1);
  });

  it('ends flat, square or round', () => {
    expect(stroked(LINE, { width: 10 })).toBeCloseTo(1000, 0);
    expect(stroked(LINE, { width: 10, cap: 'square' })).toBeCloseTo(1100, 0);
    expect(stroked(LINE, { width: 10, cap: 'round' })).toBeCloseTo(
      1000 + Math.PI * 25,
      0,
    );
  });

  it('follows a curve within a fraction of a pixel', () => {
    // A ring round a circle: π(55² − 45²).
    expect(stroked(circle(0, 0, 50), { width: 10 })).toBeCloseTo(
      Math.PI * 1000,
      0,
    );
  });

  it('fills a curve tighter than the stroke is wide', () => {
    // Its inside folds over itself: a disc of the outside's radius.
    const disc = stroked(circle(0, 0, 5), { width: 20, join: 'round' });
    expect(disc / (Math.PI * 225)).toBeCloseTo(1, 2);
    const tight: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0, out: { x: 40, y: 0 } },
          { x: 0, y: 4, in: { x: 40, y: 4 } },
        ],
      },
    ];
    const hook = cleanOutline(lib, strokeLoops(tight, { width: 6 }));
    expect(hook).not.toEqual([]);
    expect(area(hook)).toBeGreaterThan(100);
  });

  it('cuts dashes, and dots round', () => {
    const dashes = cleanOutline(
      lib,
      strokeLoops(LINE, { width: 2, dashes: [10, 10] }),
    );
    expect(dashes).toHaveLength(5);
    expect(area(dashes)).toBeCloseTo(100, 0);
    const dots = cleanOutline(
      lib,
      strokeLoops(LINE, { width: 4, dashes: [0.001, 20], cap: 'round' }),
    );
    expect(dots).toHaveLength(5);
    expect(area(dots)).toBeCloseTo(5 * Math.PI * 4, 0);
  });

  it('sits inside or outside a closed path, and takes arrowheads on', () => {
    const box = square(0, 0, 100);
    expect(
      area(outlineStroke(lib, box, { width: 10, align: 'inside' })),
    ).toBeCloseTo(10000 - 6400, 0);
    expect(
      area(outlineStroke(lib, box, { width: 10, align: 'outside' })),
    ).toBeCloseTo(14400 - 10000, 0);
    const arrow: PathData = [
      {
        closed: true,
        points: [
          { x: 100, y: -10 },
          { x: 120, y: 0 },
          { x: 100, y: 10 },
        ],
      },
    ];
    expect(
      area(outlineStroke(lib, LINE, { width: 4 }, { arrows: arrow })),
    ).toBeCloseTo(400 + 200, 0);
  });
});

describe('offset path', () => {
  const box: Outline = { path: square(0, 0, 100), fillRule: 'nonzero' };

  it('grows an outline with sharp, round or beveled corners', () => {
    expect(area(offsetPath(lib, box, 10))).toBeCloseTo(14400, 0);
    expect(area(offsetPath(lib, box, 10, { join: 'round' }))).toBeCloseTo(
      14400 - 4 * (100 - Math.PI * 25),
      0,
    );
    expect(area(offsetPath(lib, box, 10, { join: 'bevel' }))).toBeCloseTo(
      14400 - 4 * 50,
      0,
    );
  });

  it('shrinks it, and leaves nothing when it shrinks away', () => {
    expect(area(offsetPath(lib, box, -10))).toBeCloseTo(6400, 0);
    expect(offsetPath(lib, box, -60)).toEqual([]);
  });

  it('grows a circle into a bigger circle', () => {
    const grown = offsetPath(
      lib,
      { path: circle(0, 0, 50), fillRule: 'nonzero' },
      10,
      { join: 'round' },
    );
    // Within what four curves make of a circle.
    expect(area(grown) / (Math.PI * 3600)).toBeCloseTo(1, 3);
  });

  it('makes a band round an open line', () => {
    expect(
      area(
        offsetPath(lib, { path: LINE, fillRule: 'nonzero' }, 5, {
          join: 'bevel',
        }),
      ),
    ).toBeCloseTo(1000, 0);
  });
});

describe('simplify and smooth', () => {
  it('fits a polygon of many points with a few curves', () => {
    const many: PathData = [
      {
        closed: true,
        points: Array.from({ length: 72 }, (_, i) => ({
          x: 50 * Math.cos((i * Math.PI) / 36),
          y: 50 * Math.sin((i * Math.PI) / 36),
        })),
      },
    ];
    const simple = simplifyPath(lib, many, { tolerance: 1 });
    expect(simple[0].points.length).toBeLessThan(12);
    expect(simple[0].closed).toBe(true);
    // Within the tolerance all round.
    expect(Math.abs(area(simple) - area(many))).toBeLessThan(Math.PI * 100);
  });

  it('keeps the corners where they are', () => {
    // A square with points along its sides.
    const sides: PathData = [
      {
        closed: true,
        points: [
          { x: 0, y: 0 },
          { x: 50, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 50 },
          { x: 100, y: 100 },
          { x: 50, y: 100 },
          { x: 0, y: 100 },
          { x: 0, y: 50 },
        ],
      },
    ];
    const [simple] = simplifyPath(lib, sides, { tolerance: 1 });
    expect(simple.points.map(({ x, y }) => [x, y])).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ]);
    expect(area([simple])).toBeCloseTo(10000, 0);
  });

  it('smooths every point of a path', () => {
    const [smooth] = smoothPath(lib, square(0, 0, 100));
    expect(smooth.points).toHaveLength(4);
    expect(smooth.points.every((point) => point.in && point.out)).toBe(true);
    // Round through the corners: near the circle that passes them.
    expect(area([smooth]) / (Math.PI * 5000)).toBeCloseTo(1, 1);
  });
});

describe('the rest of the Pathfinder', () => {
  const a: Outline = { path: square(0, 0, 100), fillRule: 'nonzero' };
  const b: Outline = { path: square(50, 50, 100), fillRule: 'nonzero' };
  const pieces = (op: Parameters<typeof pathfinder>[1], keys?: string[]) =>
    pathfinder(lib, op, [a, b], { keys }).map((piece) => [
      piece.from,
      Math.round(area(piece.path)),
    ]);

  it('divides into every face, each in the color on top there', () => {
    expect(pieces('divide')).toEqual([
      [0, 7500],
      [1, 2500],
      [1, 7500],
    ]);
    expect(pieces('outline')).toEqual(pieces('divide'));
  });

  it('trims what is hidden, and merges the same colors', () => {
    expect(pieces('trim')).toEqual([
      [0, 7500],
      [1, 10000],
    ]);
    expect(pieces('merge', ['red', 'red'])).toEqual([[0, 17500]]);
    expect(pieces('merge', ['red', 'blue'])).toEqual(pieces('trim'));
  });

  it('crops to the one in front, and takes those behind from it', () => {
    expect(pieces('crop')).toEqual([[0, 2500]]);
    expect(pieces('minus_back')).toEqual([[1, 7500]]);
  });

  it('splits faces into their separate parts', () => {
    const bar: Outline = {
      path: [
        {
          closed: true,
          points: [
            { x: 40, y: -10 },
            { x: 60, y: -10 },
            { x: 60, y: 110 },
            { x: 40, y: 110 },
          ],
        },
      ],
      fillRule: 'nonzero',
    };
    const made = pathfinder(lib, 'divide', [a, bar]).map((piece) => [
      piece.from,
      Math.round(area(piece.path)),
    ]);
    expect(made).toEqual([
      [0, 4000],
      [0, 4000],
      [1, 2000],
      [1, 200],
      [1, 200],
    ]);
  });
});

describe('Shape Builder', () => {
  const a: Outline = { path: square(0, 0, 100), fillRule: 'nonzero' };
  const b: Outline = { path: square(50, 50, 100), fillRule: 'nonzero' };
  const built = (merge: PathXY[][], erase: PathXY[] = []) =>
    shapeBuilder(lib, [a, b], { merge, erase }).map((piece) => [
      piece.from,
      Math.round(area(piece.path)),
    ]);
  const A = { x: 25, y: 25 };
  const BOTH = { x: 75, y: 75 };
  const B = { x: 125, y: 125 };

  it('without strokes keeps every region', () => {
    expect(built([])).toEqual([
      [0, 7500],
      [1, 2500],
      [1, 7500],
    ]);
  });

  it('merges the regions a stroke crosses, painted as the first', () => {
    expect(built([[A, BOTH]])).toEqual([
      [0, 10000],
      [1, 7500],
    ]);
    expect(built([[B, BOTH, A]])).toEqual([[1, 17500]]);
  });

  it('takes away the regions erased, and ignores points outside', () => {
    expect(built([], [BOTH, { x: 500, y: 500 }])).toEqual([
      [0, 7500],
      [1, 7500],
    ]);
    expect(built([[A, B]], [BOTH])).toEqual([[0, 15000]]);
  });
});

describe('the Shaper’s scribble', () => {
  const a: Outline = { path: square(0, 0, 100), fillRule: 'nonzero' };
  const b: Outline = { path: square(50, 50, 100), fillRule: 'nonzero' };
  const far: Outline = { path: square(300, 0, 50), fillRule: 'nonzero' };
  /** A zigzag from `from` to `to`, back and forth across the line. */
  const zigzag = (from: PathXY, to: PathXY, swing = 6): PathXY[] =>
    Array.from({ length: 13 }, (_, i) => ({
      x: from.x + ((to.x - from.x) * i) / 12 + (i % 2 ? swing : -swing),
      y: from.y + ((to.y - from.y) * i) / 12 + (i % 2 ? -swing : swing),
    }));
  const scribbled = (line: PathXY[]) => {
    const made = shaperScribble(lib, [a, b, far], line);
    return (
      made && {
        used: made.used,
        pieces: made.pieces.map((piece) => [
          piece.from,
          Math.round(area(piece.path)),
        ]),
      }
    );
  };

  it('punches out where shapes overlap, the shapes it is not in left alone', () => {
    expect(scribbled(zigzag({ x: 65, y: 65 }, { x: 85, y: 85 }))).toEqual({
      used: [0, 1],
      pieces: [
        [0, 7500],
        [1, 7500],
      ],
    });
  });

  it('merges the regions it crosses, painted as the one it began in', () => {
    expect(scribbled(zigzag({ x: 125, y: 125 }, { x: 25, y: 25 }))).toEqual({
      used: [0, 1],
      pieces: [[1, 17500]],
    });
  });

  it('takes a shape alone away, and is nothing over no shape', () => {
    expect(scribbled(zigzag({ x: 310, y: 10 }, { x: 340, y: 40 }))).toEqual({
      used: [2],
      pieces: [],
    });
    expect(scribbled(zigzag({ x: 200, y: 200 }, { x: 250, y: 250 }))).toBe(
      null,
    );
  });
});

describe('a layer’s outline as shapes', () => {
  const FRAME = { width: 200, height: 100 };

  it('outlines a shape’s stroke where the canvas draws it', () => {
    const outline = layerStrokeOutline(
      lib,
      'shape',
      {
        shape: 'rect',
        placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 90 },
        strokeWidth: 2,
        join: 'miter',
      },
      FRAME,
    );
    // A 100 × 50 box, 2 wide: 102 × 52 − 98 × 48.
    expect(area(outline ?? [])).toBeCloseTo(600, 0);
    // Turned a quarter about the box's middle (100, 50): 52 tall, 102 wide turned.
    const xs = flatten(outline ?? [])
      .flat()
      .map((point) => point.x);
    expect(Math.min(...xs)).toBeCloseTo(74, 3);
    expect(Math.max(...xs)).toBeCloseTo(126, 3);
  });

  it('outlines each copy live effects make, arrowheads and all', () => {
    const outline = layerStrokeOutline(
      lib,
      'shape',
      {
        shape: 'line',
        placement: { x: 0.25, y: 0.2, width: 0.5, height: 0.1, rotation: 0 },
        strokeWidth: 2,
        cap: 'butt',
        arrowEnd: 'triangle',
        // A copy 40% of the shorter side (40 px) down.
        effects: [{ type: 'transform', moveY: 40, copies: 1 }],
      },
      FRAME,
    );
    const ys = flatten(outline ?? [])
      .flat()
      .map((point) => point.y);
    // The line at 25 px and its copy at 65 px, each 2 wide and more
    // where the arrowhead is.
    expect(Math.min(...ys)).toBeLessThan(24);
    expect(Math.max(...ys)).toBeGreaterThan(66);
    const plain = layerStrokeOutline(
      lib,
      'shape',
      {
        shape: 'line',
        placement: { x: 0.25, y: 0.2, width: 0.5, height: 0.1, rotation: 0 },
        strokeWidth: 2,
        cap: 'butt',
        arrowEnd: 'triangle',
      },
      FRAME,
    );
    expect(area(outline ?? [])).toBeCloseTo(2 * area(plain ?? []), 0);
  });

  it('outlines a width that changes along the line as one shape', () => {
    const line = (values: Record<string, unknown>) =>
      layerStrokeOutline(
        lib,
        'shape',
        {
          shape: 'line',
          placement: { x: 0.25, y: 0.5, width: 0.5, height: 0.1, rotation: 0 },
          strokeWidth: 10,
          cap: 'butt',
          ...values,
        },
        FRAME,
      ) ?? [];
    // 100 long, 10 wide at most.
    expect(area(line({ widthProfile: 'taper-end' }))).toBeCloseTo(500, -1);
    const lens = line({ widthProfile: 'lens' });
    expect(area(lens) / 1000).toBeCloseTo(2 / Math.PI, 2);
    // Tidied into one loop.
    expect(lens).toHaveLength(1);
    const points = line({
      widthProfile: 'custom',
      widthPoints: [
        { at: 0, width: 100 },
        { at: 100, width: 300 },
      ],
    });
    expect(area(points)).toBeCloseTo(2000, -1);
  });

  it('takes a line’s arrowheads with it, and nothing without a stroke', () => {
    const line = (values: Record<string, unknown>) =>
      layerStrokeOutline(
        lib,
        'shape',
        {
          shape: 'line',
          placement: { x: 0.25, y: 0.5, width: 0.5, height: 0.1, rotation: 0 },
          strokeWidth: 2,
          cap: 'butt',
          ...values,
        },
        FRAME,
      );
    expect(area(line({}) ?? [])).toBeCloseTo(200, 0);
    // A triangle 6 long, 6 across.
    expect(area(line({ arrowEnd: 'triangle' }) ?? [])).toBeCloseTo(218, 0);
    expect(
      layerStrokeOutline(lib, 'shape', { shape: 'rect' }, FRAME),
    ).toBeNull();
    expect(layerStrokeOutline(lib, 'adjust', {}, FRAME)).toBeNull();
  });
});

describe('all a layer covers', () => {
  const FRAME = { width: 100, height: 100 };
  const ellipse = (fill: string) =>
    layerDrawnOutline(
      lib,
      'shape',
      {
        shape: 'ellipse',
        fill,
        placement: { x: 0.1, y: 0.1, width: 0.8, height: 0.8, rotation: 0 },
        strokeWidth: 4,
      },
      FRAME,
    ) ?? [];
  const holds = (path: PathData, at: PathXY) =>
    outlinesAt(lib, [{ path, fillRule: 'nonzero' }], at).length > 0;

  it('is the stroke alone when the fill is clear, a ring', () => {
    const ring = ellipse('transparent');
    expect(holds(ring, { x: 10, y: 50 })).toBe(true);
    expect(holds(ring, { x: 50, y: 50 })).toBe(false);
    // Out to half the stroke past the edge.
    expect(holds(ring, { x: 8.5, y: 50 })).toBe(true);
    expect(holds(ring, { x: 7, y: 50 })).toBe(false);
  });

  it('is the fill and the stroke together when both draw', () => {
    const disc = ellipse('#ff0000');
    expect(holds(disc, { x: 50, y: 50 })).toBe(true);
    expect(holds(disc, { x: 8.5, y: 50 })).toBe(true);
  });
});
