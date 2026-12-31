import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  combinePaths,
  knife,
  type Outline,
  offsetPath,
  outlineStroke,
  type Paper,
  type PathOp,
  pathfinder,
  simplifyPath,
  smoothPath,
} from '../../src/core/path/path-ops';
import {
  atOnce,
  buildShapes,
  regionsOnLines,
  shapeRegions,
} from '../../src/core/path/shape-regions';
import type {
  PathData,
  PathPoint,
  PathXY,
} from '../../src/core/path/vector-path';
import {
  cubicsOf,
  distanceArea,
  filledArea,
  filledAt,
  measure,
  polygonsOf,
  subpathArea,
} from './measure-outline';

/*
 * G10, vector accuracy (docs/high-bit-pipeline.md §3 "벡터 정확도", §4):
 * the cases that break shape combining, the Pathfinder, Outline Stroke,
 * Offset Path, Simplify, Smooth, Shape Builder and the Knife, run on the
 * real operations with the real paper.js (0.16.0, the version the CDN
 * pins). Each
 * asserts what Illustrator gives: the area (worked out here, analytically
 * or on scanlines that don't use paper), the pieces and holes, points in
 * and out, no NaN. The ones we fail are `it.fails`, each with why.
 */

const lib = paper as unknown as Paper;

/* ---------- shapes ---------- */

const ring = (points: PathXY[], closed = true) => ({
  closed,
  points: points.map(({ x, y }) => ({ x, y })),
});

const polygon = (
  points: PathXY[],
  fillRule: Outline['fillRule'] = 'nonzero',
): Outline => ({ path: [ring(points)], fillRule });

/** A rectangle, clockwise on screen. */
const rect = (x0: number, y0: number, x1: number, y1: number): Outline =>
  polygon([
    { x: x0, y: y0 },
    { x: x1, y: y0 },
    { x: x1, y: y1 },
    { x: x0, y: y1 },
  ]);

const KAPPA = 0.5522847498307936;

/** A circle of four cubics, clockwise on screen (`reverse` the other way). */
function circlePath(cx: number, cy: number, r: number, reverse = false) {
  const k = r * KAPPA;
  const points: PathPoint[] = [
    {
      x: cx + r,
      y: cy,
      in: { x: cx + r, y: cy - k },
      out: { x: cx + r, y: cy + k },
    },
    {
      x: cx,
      y: cy + r,
      in: { x: cx + k, y: cy + r },
      out: { x: cx - k, y: cy + r },
    },
    {
      x: cx - r,
      y: cy,
      in: { x: cx - r, y: cy + k },
      out: { x: cx - r, y: cy - k },
    },
    {
      x: cx,
      y: cy - r,
      in: { x: cx - k, y: cy - r },
      out: { x: cx + k, y: cy - r },
    },
  ];
  return {
    closed: true,
    points: reverse
      ? points
          .reverse()
          .map(({ x, y, in: a, out: b }) => ({ x, y, in: b, out: a }))
      : points,
  };
}

const circle = (cx: number, cy: number, r: number): Outline => ({
  path: [circlePath(cx, cy, r)],
  fillRule: 'nonzero',
});

/** The exact area of our four-cubic circle (a hair over πr²). */
const circleArea = (r: number) =>
  subpathArea(cubicsOf([circlePath(0, 0, r)])[0]);

/** The same circle cut into eight cubics (each halved): the same curve, other points. */
function halvedCircle(cx: number, cy: number, r: number): Outline {
  const [curves] = cubicsOf([circlePath(cx, cy, r)]);
  const mid = (a: PathXY, b: PathXY) => ({
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  });
  const points: PathPoint[] = [];
  for (const [p0, p1, p2, p3] of curves) {
    const a = mid(p0, p1);
    const b = mid(p1, p2);
    const c = mid(p2, p3);
    const d = mid(a, b);
    const e = mid(b, c);
    const m = mid(d, e);
    if (points.length) points[points.length - 1].out = a;
    else points.push({ ...p0, out: a });
    points.push({ ...m, in: d, out: e });
    points.push({ ...p3, in: c });
  }
  // The last point is the first again.
  const last = points.pop() as PathPoint;
  points[0].in = last.in;
  return { path: [{ closed: true, points }], fillRule: 'nonzero' };
}

const moved = (outline: Outline, dx: number, dy: number): Outline => ({
  fillRule: outline.fillRule,
  path: outline.path.map(({ closed, points }) => ({
    closed,
    points: points.map((p) => ({
      x: p.x + dx,
      y: p.y + dy,
      ...(p.in ? { in: { x: p.in.x + dx, y: p.in.y + dy } } : {}),
      ...(p.out ? { out: { x: p.out.x + dx, y: p.out.y + dy } } : {}),
    })),
  })),
});

const star = (cx: number, cy: number, outer: number, inner: number) =>
  Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? inner : outer;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
  });

/** A small seeded random, so the 50 circles are the same every run. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- what to expect ---------- */

type Expect = {
  area: number;
  /** Relative, on the curves (exact Green's area). */
  tolerance?: number;
  /**
   * Relative, on scanlines (both fill rules); null for slivers thinner
   * than a scanline apart, where the exact area alone can tell.
   */
  scanTolerance?: number | null;
  outsides?: number;
  holes?: number;
  inside?: PathXY[];
  outside?: PathXY[];
};

/**
 * A result covers `area` (exactly, on its curves) and fills it by either
 * fill rule, with the parts, holes and points asked for, every number a
 * number and no zero-area subpaths.
 */
function expectOutline(result: PathData, want: Expect) {
  const got = measure(result);
  expect(got.finite, 'every coordinate a number').toBe(true);
  expect(result.length, 'not empty').toBeGreaterThan(0);
  const close = (value: number, tolerance: number, what: string) =>
    expect(
      Math.abs(value - want.area),
      `${what} ${value} against ${want.area}`,
    ).toBeLessThanOrEqual(Math.abs(want.area) * tolerance + 1e-12);
  close(got.area, want.tolerance ?? 1e-6, 'area');
  if (want.scanTolerance !== null) {
    close(got.nonzero, want.scanTolerance ?? 2e-3, 'nonzero area');
    close(got.evenodd, want.scanTolerance ?? 2e-3, 'even-odd area');
  }
  expect(got.slivers, 'zero-area subpaths').toBe(0);
  if (want.outsides !== undefined)
    expect(got.outsides, 'parts').toBe(want.outsides);
  if (want.holes !== undefined) expect(got.holes, 'holes').toBe(want.holes);
  for (const at of want.inside ?? []) {
    expect(filledAt(result, at), `filled at ${at.x},${at.y}`).toBe(true);
  }
  for (const at of want.outside ?? []) {
    expect(filledAt(result, at), `empty at ${at.x},${at.y}`).toBe(false);
  }
}

/** Nothing left: no outline, or only ones without area. */
function expectEmpty(result: PathData, scale = 1) {
  const got = measure(result);
  expect(got.finite).toBe(true);
  expect(got.area, 'no area').toBeLessThanOrEqual(scale * 1e-9);
  expect(result, 'no junk subpaths').toEqual([]);
}

const combine = (op: PathOp, ...outlines: Outline[]) =>
  combinePaths(lib, op, outlines);

/** A small square apart from the rest, so `unite` runs its boolean and tidies the rest. */
const far = rect(500, 500, 510, 510);

/* ---------- the corpus ---------- */

describe('G10: shapes that touch', () => {
  const a = rect(0, 0, 100, 100);
  const corner = rect(100, 100, 200, 200);
  const edge = rect(100, 0, 200, 100);
  const partEdge = rect(100, 50, 200, 150);

  it('at one corner: unite keeps both, intersect is empty', () => {
    expectOutline(combine('unite', a, corner), {
      area: 20_000,
      inside: [
        { x: 50, y: 50 },
        { x: 150, y: 150 },
      ],
      outside: [
        { x: 150, y: 50 },
        { x: 50, y: 150 },
      ],
    });
    expectEmpty(combine('intersect', a, corner));
    expectOutline(combine('subtract', a, corner), {
      area: 10_000,
      outsides: 1,
    });
    expectOutline(combine('exclude', a, corner), { area: 20_000 });
  });

  it('along a whole edge: one part, nothing shared', () => {
    expectOutline(combine('unite', a, edge), {
      area: 20_000,
      outsides: 1,
      holes: 0,
    });
    expectEmpty(combine('intersect', a, edge));
    expectOutline(combine('subtract', a, edge), { area: 10_000, outsides: 1 });
    expectOutline(combine('exclude', a, edge), { area: 20_000 });
  });

  it('along part of an edge', () => {
    expectOutline(combine('unite', a, partEdge), {
      area: 20_000,
      outsides: 1,
      holes: 0,
      inside: [{ x: 150, y: 125 }],
      outside: [
        { x: 50, y: 125 },
        { x: 150, y: 25 },
      ],
    });
    expectEmpty(combine('intersect', a, partEdge));
  });
});

describe('G10: coincident edges and identical shapes', () => {
  it('identical squares', () => {
    const a = rect(0, 0, 100, 100);
    const result = combine('unite', a, rect(0, 0, 100, 100));
    expectOutline(result, { area: 10_000, outsides: 1, holes: 0 });
    // Illustrator gives the square back: four corners.
    expect(measure(result).points).toBe(4);
    expectOutline(combine('intersect', a, rect(0, 0, 100, 100)), {
      area: 10_000,
      outsides: 1,
    });
    expectEmpty(combine('subtract', a, rect(0, 0, 100, 100)));
    expectEmpty(combine('exclude', a, rect(0, 0, 100, 100)));
  });

  it('identical circles', () => {
    const area = circleArea(50);
    const a = circle(50, 50, 50);
    expectOutline(combine('unite', a, circle(50, 50, 50)), {
      area,
      outsides: 1,
      holes: 0,
    });
    expectOutline(combine('intersect', a, circle(50, 50, 50)), {
      area,
      outsides: 1,
    });
    expectEmpty(combine('subtract', a, circle(50, 50, 50)));
    expectEmpty(combine('exclude', a, circle(50, 50, 50)));
  });

  it('the same circle cut at other points (eight curves, not four)', () => {
    const area = circleArea(50);
    const a = circle(50, 50, 50);
    const b = halvedCircle(50, 50, 50);
    expect(measure(b.path).area).toBeCloseTo(area, 6);
    expectOutline(combine('unite', a, b), { area, outsides: 1, holes: 0 });
    expectOutline(combine('intersect', a, b), { area, outsides: 1 });
    expectEmpty(combine('subtract', a, b));
  });

  it('two squares sharing their top and bottom edges', () => {
    const a = rect(0, 0, 100, 100);
    const b = rect(50, 0, 150, 100);
    expectOutline(combine('unite', a, b), {
      area: 15_000,
      outsides: 1,
      holes: 0,
    });
    expectOutline(combine('intersect', a, b), { area: 5_000, outsides: 1 });
    expectOutline(combine('subtract', a, b), { area: 5_000, outsides: 1 });
    expectOutline(combine('exclude', a, b), {
      area: 10_000,
      outsides: 2,
      outside: [{ x: 75, y: 50 }],
    });
  });
});

describe('G10: which way the parts wind', () => {
  // Paper 0.12 traced Exclude's parts without reorienting them, so a part
  // beside another could wind against it and read as a hole (as
  // `islands` tells them); 0.15 reorients them (paper #2064).
  it('exclude winds every part the same way', () => {
    const result = combine(
      'exclude',
      rect(0, 0, 100, 100),
      rect(50, 0, 150, 100),
    );
    expect(measure(result).misoriented).toBe(0);
  });

  it('unite, subtract and intersect wind parts one way, holes the other', () => {
    const big = rect(0, 0, 100, 100);
    for (const result of [
      combine('subtract', big, rect(25, 25, 75, 75)),
      combine('unite', big, rect(200, 0, 300, 100)),
      combine('intersect', big, rect(50, 50, 150, 150)),
    ]) {
      expect(measure(result).misoriented).toBe(0);
    }
  });
});

describe('G10: a shape inside another, sharing an edge', () => {
  const big = rect(0, 0, 100, 100);

  it('in a corner, sharing two edges: subtract leaves an L, no hole', () => {
    const small = rect(0, 0, 50, 50);
    expectOutline(combine('subtract', big, small), {
      area: 7_500,
      outsides: 1,
      holes: 0,
      inside: [
        { x: 75, y: 75 },
        { x: 25, y: 75 },
      ],
      outside: [{ x: 25, y: 25 }],
    });
    expectOutline(combine('intersect', big, small), {
      area: 2_500,
      outsides: 1,
    });
    expectOutline(combine('unite', big, small), { area: 10_000, outsides: 1 });
  });

  it('against one edge: subtract leaves a notch, no hole', () => {
    expectOutline(combine('subtract', big, rect(0, 25, 25, 75)), {
      area: 8_750,
      outsides: 1,
      holes: 0,
      outside: [{ x: 10, y: 50 }],
    });
  });

  it('well inside: subtract leaves a hole', () => {
    expectOutline(combine('subtract', big, rect(25, 25, 75, 75)), {
      area: 7_500,
      outsides: 1,
      holes: 1,
      outside: [{ x: 50, y: 50 }],
      inside: [{ x: 10, y: 10 }],
    });
  });

  it('a circle touching all four sides: four corners left', () => {
    const area = circleArea(50);
    expectOutline(combine('subtract', big, circle(50, 50, 50)), {
      area: 10_000 - area,
      tolerance: 1e-5,
      outside: [{ x: 50, y: 50 }],
      inside: [
        { x: 2, y: 2 },
        { x: 98, y: 98 },
      ],
    });
    expectOutline(combine('intersect', big, circle(50, 50, 50)), {
      area,
      tolerance: 1e-5,
      outsides: 1,
    });
  });
});

describe('G10: very small and very large', () => {
  it('0.01 px squares overlapping by half', () => {
    const a = rect(0, 0, 0.01, 0.01);
    const b = rect(0.005, 0, 0.015, 0.01);
    expectOutline(combine('unite', a, b), { area: 1.5e-4, outsides: 1 });
    expectOutline(combine('intersect', a, b), { area: 0.5e-4, outsides: 1 });
    expectOutline(combine('subtract', a, b), { area: 0.5e-4, outsides: 1 });
    expectOutline(combine('exclude', a, b), { area: 1e-4, outsides: 2 });
  });

  it('a 0.01 px hole in a 100 px square', () => {
    expectOutline(
      combine('subtract', rect(0, 0, 100, 100), rect(50, 50, 50.01, 50.01)),
      { area: 10_000 - 1e-4, tolerance: 1e-9, outsides: 1, holes: 1 },
    );
  });

  it('squares out at 300,000 px', () => {
    const at = 300_000;
    const a = rect(at, at, at + 100, at + 100);
    const b = rect(at + 50, at + 50, at + 150, at + 150);
    expectOutline(combine('unite', a, b), { area: 17_500, outsides: 1 });
    expectOutline(combine('intersect', a, b), { area: 2_500, outsides: 1 });
    expectOutline(combine('subtract', a, b), { area: 7_500, outsides: 1 });
    expectOutline(combine('exclude', a, b), { area: 15_000, outsides: 2 });
  });

  it('1 px squares out at 300,000 px, overlapping corner to corner', () => {
    const at = 299_999.5;
    const a = rect(at, at, at + 1, at + 1);
    const b = rect(at + 0.5, at + 0.5, at + 1.5, at + 1.5);
    expectOutline(combine('unite', a, b), { area: 1.75, outsides: 1 });
    expectOutline(combine('intersect', a, b), { area: 0.25, outsides: 1 });
  });

  /** Two w-wide squares side by side, half over each other, their tops and bottoms in line. */
  const sideBySide = (x: number, y: number, w: number) => [
    rect(x, y, x + w, y + w),
    rect(x + w / 2, y, x + 1.5 * w, y + w),
  ];

  it('in-line edges out at x = 300,000 px', () => {
    const [a, b] = sideBySide(300_000, 0, 100);
    expectOutline(combine('unite', a, b), { area: 15_000, outsides: 1 });
    expectOutline(combine('exclude', a, b), { area: 10_000, outsides: 2 });
  });

  it('in-line edges at y = 16,000 px', () => {
    const [a, b] = sideBySide(0, 16_000, 100);
    expectOutline(combine('unite', a, b), { area: 15_000, outsides: 1 });
    expectOutline(combine('exclude', a, b), { area: 10_000, outsides: 2 });
  });

  // From y ≈ 16,400 px on, edges lying on each other have bounds that
  // only touch, and paper 0.12's strict bounds checks (> and <) never
  // intersected them: unite gave the first square alone, exclude both
  // whole. 0.15 lets touching bounds meet (paper #1940, #1882).
  it('in-line edges out at y = 300,000 px', () => {
    const [a, b] = sideBySide(0, 300_000, 100);
    expectOutline(combine('unite', a, b), { area: 15_000, outsides: 1 });
    expectOutline(combine('exclude', a, b), { area: 10_000, outsides: 2 });
  });

  // The same, for shapes big enough that their own bottom edges reach
  // past y ≈ 16,400 px (paper 0.12's unite gave 2·w², both whole).
  it('in-line edges of 20,000 px squares at the origin', () => {
    const [a, b] = sideBySide(0, 0, 20_000);
    expectOutline(combine('unite', a, b), {
      area: 1.5 * 20_000 ** 2,
      outsides: 1,
    });
  });

  it('circles 100,000 px across: their lens', () => {
    const r = 100_000;
    // The four-cubic circle is a hair off a true one (2.7e-4 at most).
    const lens = r * r * ((2 * Math.PI) / 3 - Math.sqrt(3) / 2);
    const result = combine(
      'intersect',
      circle(150_000, 150_000, r),
      circle(250_000, 150_000, r),
    );
    expectOutline(result, { area: lens, tolerance: 1e-3, outsides: 1 });
    // Inclusion–exclusion holds exactly whatever the circles are.
    const union = measure(
      combine(
        'unite',
        circle(150_000, 150_000, r),
        circle(250_000, 150_000, r),
      ),
    ).area;
    expect(
      Math.abs(union + measure(result).area - 2 * circleArea(r)),
    ).toBeLessThan(2 * circleArea(r) * 1e-9);
  });
});

describe('G10: near-degenerate slivers', () => {
  const a = rect(0, 0, 100, 100);
  const b = rect(0, 0.001, 100, 100.001);

  it('a square less itself moved down 0.001 px: a 0.1 px² sliver', () => {
    expectOutline(combine('subtract', a, b), {
      area: 0.1,
      tolerance: 1e-6,
      scanTolerance: null,
      outsides: 1,
    });
    expectOutline(combine('intersect', a, b), { area: 9_999.9, outsides: 1 });
    expectOutline(combine('unite', a, b), { area: 10_000.1, outsides: 1 });
    expectOutline(combine('exclude', a, b), {
      area: 0.2,
      scanTolerance: null,
      outsides: 2,
    });
  });

  it('a square and itself turned 0.00001 rad: inclusion–exclusion holds', () => {
    const turn = 1e-5;
    const turned = polygon(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ].map(({ x, y }) => {
        const dx = x - 50;
        const dy = y - 50;
        return {
          x: 50 + dx * Math.cos(turn) - dy * Math.sin(turn),
          y: 50 + dx * Math.sin(turn) + dy * Math.cos(turn),
        };
      }),
    );
    const union = measure(combine('unite', a, turned)).area;
    const both = measure(combine('intersect', a, turned)).area;
    const only = measure(combine('subtract', a, turned)).area;
    const either = measure(combine('exclude', a, turned)).area;
    expect(union).toBeGreaterThan(10_000);
    expect(both).toBeLessThan(10_000);
    expect(Math.abs(union + both - 20_000)).toBeLessThan(1e-6);
    expect(Math.abs(only - (10_000 - both))).toBeLessThan(1e-6);
    expect(Math.abs(either - (union - both))).toBeLessThan(1e-6);
    // The eight slivers at the corners, each 0.5 · 50² · tan(turn)-ish.
    expect(union - both).toBeGreaterThan(0.09);
    expect(union - both).toBeLessThan(0.11);
  });
});

describe('G10: paths that cross themselves', () => {
  const bowtie = [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    { x: 100, y: 0 },
    { x: 0, y: 100 },
  ];

  it('a figure 8 (bow tie) comes out as its two lobes, either rule', () => {
    for (const rule of ['nonzero', 'evenodd'] as const) {
      const result = combine('unite', polygon(bowtie, rule), far);
      expectOutline(result, {
        area: 5_000 + 100,
        outsides: 3,
        holes: 0,
        inside: [
          { x: 20, y: 50 },
          { x: 80, y: 50 },
        ],
        outside: [
          { x: 50, y: 20 },
          { x: 50, y: 80 },
        ],
      });
    }
  });

  /** A five-pointed star drawn in one line, crossing itself: its middle wound twice. */
  const pentagram = [0, 2, 4, 1, 3].map((i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    return { x: 100 + 100 * Math.cos(angle), y: 100 + 100 * Math.sin(angle) };
  });

  it('a pentagram, nonzero: its middle filled', () => {
    const input = polygon(pentagram, 'nonzero');
    expectOutline(combine('unite', input, far), {
      area: filledArea(input.path, 'nonzero', 8_000) + 100,
      tolerance: 1e-4,
      holes: 0,
      inside: [
        { x: 100, y: 30 },
        { x: 100, y: 105 },
      ],
    });
  });

  // Fails (paper.js 0.16): the filled star comes back as its five points,
  // triangles touching at their tips, instead of one star round a pentagon
  // hole (0.12). Both fill the same, but as separate parts the star splits
  // into five where parts are taken apart (Divide, selection). Which form
  // Illustrator gives is not checked yet (docs/high-bit-pipeline.md G10).
  it.fails('a pentagram, even-odd: its middle empty', () => {
    const input = polygon(pentagram, 'evenodd');
    expectOutline(combine('unite', input, far), {
      area: filledArea(input.path, 'evenodd', 8_000) + 100,
      tolerance: 1e-4,
      holes: 1,
      inside: [{ x: 100, y: 30 }],
      outside: [{ x: 100, y: 105 }],
    });
  });

  // A path that runs round the same square twice (winding 2): paper 0.12
  // dropped edges lying on edges of the same path, so it vanished
  // nonzero; 0.16's rewrite of the booleans keeps them.
  it('a square wound twice: filled nonzero, empty even-odd', () => {
    const twice = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expectOutline(combine('unite', polygon(twice, 'nonzero'), far), {
      area: 10_100,
      outsides: 2,
    });
    expectOutline(combine('unite', polygon(twice, 'evenodd'), far), {
      area: 100,
      outsides: 1,
    });
  });

  it('a curve looping over itself (one cubic, closed)', () => {
    const loop: Outline = {
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0, out: { x: 300, y: 200 } },
            { x: 200, y: 0, in: { x: -100, y: 200 } },
          ],
        },
      ],
      fillRule: 'nonzero',
    };
    for (const rule of ['nonzero', 'evenodd'] as const) {
      const input = { ...loop, fillRule: rule };
      const truth = filledArea(input.path, rule, 8_000);
      expectOutline(combine('unite', input, far), {
        area: truth + 100,
        tolerance: 1e-4,
      });
    }
  });

  it('a curve from one point back to it (one point, closed)', () => {
    const drop: Outline = {
      path: [
        {
          closed: true,
          points: [
            { x: 0, y: 0, in: { x: -100, y: 200 }, out: { x: 100, y: 200 } },
          ],
        },
      ],
      fillRule: 'nonzero',
    };
    // Its area, integrated along the curve: 6,000 px².
    expectOutline(combine('unite', drop, far), {
      area: 6_000 + 100,
      tolerance: 1e-4,
      outsides: 2,
    });
  });
});

describe('G10: fifty overlapping circles', () => {
  const random = seeded(10);
  const circles = Array.from({ length: 50 }, () =>
    circle(random() * 400, random() * 400, 20 + random() * 40),
  );
  const all = circles.flatMap(({ path }) => path);
  // Same winding each: nonzero is the union, even-odd what an odd number cover.
  const union = filledArea(all, 'nonzero', 8_000);
  const odd = filledArea(all, 'evenodd', 8_000);
  /** Parts: circles overlapping (centres closer than their radii) linked. */
  const parts = (() => {
    const centre = circles.map(({ path }) => {
      const [first, , third] = path[0].points;
      return {
        x: (first.x + third.x) / 2,
        y: (first.y + third.y) / 2,
        r: (first.x - third.x) / 2,
      };
    });
    const root = centre.map((_, i) => i);
    const find = (i: number): number => (root[i] === i ? i : find(root[i]));
    centre.forEach((a, i) => {
      centre.forEach((b, j) => {
        if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r)
          root[find(i)] = find(j);
      });
    });
    return new Set(centre.map((_, i) => find(i))).size;
  })();

  it('unite: their union, one outline per cluster', () => {
    expectOutline(combinePaths(lib, 'unite', circles), {
      area: union,
      tolerance: 1e-4,
      outsides: parts,
    });
  });

  it('exclude: where an odd number of them cover', () => {
    expectOutline(combinePaths(lib, 'exclude', circles), {
      area: odd,
      tolerance: 1e-4,
    });
  });

  it('divide: pieces that tile the union, none overlapping', () => {
    const pieces = pathfinder(lib, 'divide', circles);
    expect(pieces.length).toBeGreaterThan(50);
    const total = pieces.reduce(
      (sum, { path }) => sum + measure(path, 200).area,
      0,
    );
    expect(Math.abs(total - union) / union).toBeLessThan(1e-4);
    for (const { path } of pieces) expect(measure(path, 50).finite).toBe(true);
  });
});

describe('G10: holes and compound paths', () => {
  const donut = (rule: Outline['fillRule'], holeAgainst: boolean): Outline => ({
    path: [
      rect(0, 0, 100, 100).path[0],
      holeAgainst
        ? ring([
            { x: 25, y: 25 },
            { x: 25, y: 75 },
            { x: 75, y: 75 },
            { x: 75, y: 25 },
          ])
        : rect(25, 25, 75, 75).path[0],
    ],
    fillRule: rule,
  });
  const bar = rect(40, -10, 60, 110);

  it('a ring (even-odd, or its hole wound against) united with a bar across', () => {
    for (const ringOf of [donut('evenodd', false), donut('nonzero', true)]) {
      expectOutline(combine('unite', ringOf, bar), {
        area: 8_900,
        outsides: 1,
        holes: 2,
        inside: [
          { x: 50, y: 50 },
          { x: 50, y: 105 },
          { x: 10, y: 10 },
        ],
        outside: [
          { x: 30, y: 50 },
          { x: 70, y: 50 },
        ],
      });
    }
  });

  it('a nonzero "ring" whose inside winds the same way has no hole', () => {
    expectOutline(combine('unite', donut('nonzero', false), far), {
      area: 10_100,
      holes: 0,
      inside: [{ x: 50, y: 50 }],
    });
  });

  it('a big square less a ring: a frame with an island in it', () => {
    expectOutline(
      combine('subtract', rect(-50, -50, 150, 150), donut('evenodd', false)),
      {
        area: 40_000 - 7_500,
        outsides: 2,
        holes: 1,
        inside: [
          { x: 50, y: 50 },
          { x: -25, y: -25 },
        ],
        outside: [{ x: 10, y: 10 }],
      },
    );
  });

  it('two rings crossing: what they share', () => {
    const second = moved(donut('evenodd', false), 50, 0);
    // Both rings: x 50–100 of the first ∩ x 0–50 of the second, less holes.
    // Shared columns 50–100 × 0–100, less the first's hole (50–75 × 25–75)
    // and the second's (75–100 × 25–75): 5000 − 1250 − 1250.
    expectOutline(combine('intersect', donut('evenodd', false), second), {
      area: 2_500,
      inside: [{ x: 60, y: 10 }],
      outside: [
        { x: 60, y: 50 },
        { x: 90, y: 50 },
      ],
    });
  });
});

describe('G10: curves meeting tangentially', () => {
  const c = circleArea(50);

  it('two circles touching at one point', () => {
    expectOutline(combine('unite', circle(50, 50, 50), circle(150, 50, 50)), {
      area: 2 * c,
      tolerance: 1e-6,
      inside: [
        { x: 50, y: 50 },
        { x: 150, y: 50 },
      ],
    });
    expectEmpty(
      combine('intersect', circle(50, 50, 50), circle(150, 50, 50)),
      c,
    );
    expectOutline(
      combine('subtract', circle(50, 50, 50), circle(150, 50, 50)),
      {
        area: c,
        tolerance: 1e-6,
        outsides: 1,
      },
    );
  });

  it('a circle inside another, touching it', () => {
    const big = circle(100, 100, 100);
    const small = circle(150, 100, 50);
    expectOutline(combine('subtract', big, small), {
      area: circleArea(100) - c,
      tolerance: 1e-6,
      outside: [{ x: 150, y: 100 }],
      inside: [{ x: 50, y: 100 }],
    });
    expectOutline(combine('intersect', big, small), {
      area: c,
      tolerance: 1e-6,
      outsides: 1,
    });
    expectOutline(combine('unite', big, small), {
      area: circleArea(100),
      tolerance: 1e-6,
      outsides: 1,
      holes: 0,
    });
  });

  it('a circle touching a square’s edge', () => {
    const square = rect(100, 0, 200, 100);
    expectOutline(combine('unite', circle(50, 50, 50), square), {
      area: c + 10_000,
      tolerance: 1e-6,
    });
    expectEmpty(combine('intersect', circle(50, 50, 50), square), c);
  });

  it('two circles a millionth of a pixel apart', () => {
    expectOutline(
      combine('unite', circle(50, 50, 50), circle(150.000001, 50, 50)),
      {
        area: 2 * c,
        tolerance: 1e-6,
        outsides: 2,
      },
    );
  });

  it('two circles overlapping by 0.0001 px: inclusion–exclusion holds', () => {
    const a = circle(50, 50, 50);
    const b = circle(149.9999, 50, 50);
    const union = measure(combine('unite', a, b)).area;
    const both = measure(combine('intersect', a, b)).area;
    expect(both).toBeGreaterThan(0);
    expect(Math.abs(union + both - 2 * c)).toBeLessThan(2 * c * 1e-9);
  });
});

describe('G10: Offset Path', () => {
  const square = rect(0, 0, 100, 100);
  const lShape = polygon([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
    { x: 50, y: 50 },
    { x: 50, y: 100 },
    { x: 0, y: 100 },
  ]);

  it('a square grown 10 px: sharp, round and beveled corners', () => {
    expectOutline(offsetPath(lib, square, 10, { join: 'miter' }), {
      area: 14_400,
      outsides: 1,
      holes: 0,
    });
    expectOutline(offsetPath(lib, square, 10, { join: 'round' }), {
      area: 10_000 + 4_000 + Math.PI * 100,
      tolerance: 1e-4,
      outsides: 1,
    });
    expectOutline(offsetPath(lib, square, 10, { join: 'bevel' }), {
      area: 14_200,
      outsides: 1,
    });
  });

  it('a square shrunk 10 px keeps sharp corners, whatever the join', () => {
    for (const join of ['miter', 'round', 'bevel'] as const) {
      expectOutline(offsetPath(lib, square, -10, { join }), {
        area: 6_400,
        outsides: 1,
        holes: 0,
      });
    }
  });

  it('shrunk past its middle: nothing', () => {
    expectEmpty(offsetPath(lib, square, -60, { join: 'miter' }));
    expectEmpty(offsetPath(lib, circle(50, 50, 50), -60, { join: 'round' }));
  });

  it('grown by twice its size', () => {
    expectOutline(offsetPath(lib, square, 200, { join: 'miter' }), {
      area: 500 * 500,
      outsides: 1,
    });
    // Round corners are four-cubic arcs, which bulge out up to 0.027% of
    // their radius (Illustrator's too): at 200 px, 3e-4 of the area.
    expectOutline(offsetPath(lib, square, 200, { join: 'round' }), {
      area: 10_000 + 400 * 200 + Math.PI * 200 * 200,
      tolerance: 3e-4,
      outsides: 1,
    });
  });

  it('an L, sharp corners, grown and shrunk', () => {
    expectOutline(offsetPath(lib, lShape, 10, { join: 'miter' }), {
      area: 11_900,
      outsides: 1,
    });
    expectOutline(offsetPath(lib, lShape, -10, { join: 'miter' }), {
      area: 3_900,
      outsides: 1,
    });
  });

  it('an L, round, grown and shrunk (the inner corner rounds when shrunk)', () => {
    const fill = polygonsOf(lShape.path);
    const lines = fill.map((points) => ({ points, closed: true }));
    expectOutline(offsetPath(lib, lShape, 10, { join: 'round' }), {
      area: distanceArea(lines, 10, 'grow', fill, 'nonzero', 6_000),
      tolerance: 1e-4,
      outsides: 1,
    });
    expectOutline(offsetPath(lib, lShape, -10, { join: 'round' }), {
      area: distanceArea(lines, 10, 'shrink', fill, 'nonzero', 6_000),
      tolerance: 1e-4,
      outsides: 1,
    });
  });

  it('a star’s acute corners, round, grown and shrunk', () => {
    const shape = polygon(star(100, 100, 100, 40));
    const fill = polygonsOf(shape.path);
    const lines = fill.map((points) => ({ points, closed: true }));
    for (const d of [5, 30]) {
      expectOutline(offsetPath(lib, shape, d, { join: 'round' }), {
        area: distanceArea(lines, d, 'grow', fill, 'nonzero', 6_000),
        tolerance: 1e-4,
        outsides: 1,
        holes: 0,
      });
    }
    expectOutline(offsetPath(lib, shape, -5, { join: 'round' }), {
      area: distanceArea(lines, 5, 'shrink', fill, 'nonzero', 6_000),
      tolerance: 1e-4,
      outsides: 1,
    });
    // Its inradius is about 32 px: shrunk past it, nothing.
    expectEmpty(offsetPath(lib, shape, -40, { join: 'round' }));
  });

  it('a triangle, round, by Steiner’s formula', () => {
    const tri = polygon([
      { x: 0, y: 0 },
      { x: 120, y: 0 },
      { x: 0, y: 90 },
    ]);
    // Area 5400, perimeter 360, inradius 30.
    expectOutline(offsetPath(lib, tri, 10, { join: 'round' }), {
      area: 5_400 + 360 * 10 + Math.PI * 100,
      tolerance: 1e-4,
    });
    expectOutline(offsetPath(lib, tri, -10, { join: 'round' }), {
      area: 5_400 * (20 / 30) ** 2,
      outsides: 1,
    });
  });

  it('a circle grown and shrunk stays a circle', () => {
    // The four-cubic circle is not quite round: 1e-3 is its own error.
    expectOutline(offsetPath(lib, circle(0, 0, 50), 10, { join: 'round' }), {
      area: Math.PI * 60 * 60,
      tolerance: 1e-3,
    });
    expectOutline(offsetPath(lib, circle(0, 0, 50), -10, { join: 'round' }), {
      area: Math.PI * 40 * 40,
      tolerance: 1e-3,
      outsides: 1,
    });
  });

  it('a square out at 300,000 px grown 10 px', () => {
    expectOutline(
      offsetPath(lib, rect(300_000, 300_000, 300_100, 300_100), 10, {
        join: 'miter',
      }),
      { area: 14_400, outsides: 1 },
    );
  });

  it('a 0.01 px square grown 0.01 px', () => {
    expectOutline(
      offsetPath(lib, rect(0, 0, 0.01, 0.01), 0.01, { join: 'miter' }),
      {
        area: 0.03 * 0.03,
        outsides: 1,
      },
    );
  });
});

describe('G10: Outline Stroke', () => {
  const square = rect(0, 0, 100, 100);

  it('a square’s stroke, centred, inside and outside', () => {
    expectOutline(
      outlineStroke(lib, square.path, { width: 10, join: 'miter' }),
      {
        area: 110 * 110 - 90 * 90,
        outsides: 1,
        holes: 1,
      },
    );
    expectOutline(
      outlineStroke(lib, square.path, {
        width: 10,
        join: 'miter',
        align: 'inside',
      }),
      { area: 100 * 100 - 80 * 80, outsides: 1, holes: 1 },
    );
    expectOutline(
      outlineStroke(lib, square.path, {
        width: 10,
        join: 'miter',
        align: 'outside',
      }),
      { area: 120 * 120 - 100 * 100, outsides: 1, holes: 1 },
    );
  });

  /** The truth for round joins and caps: all within half the width. */
  const band = (path: PathData, width: number) =>
    distanceArea(
      polygonsOf(path, 128).map((points, i) => ({
        points,
        closed: path[i].closed,
      })),
      width / 2,
      'band',
      [],
      'nonzero',
      6_000,
    );

  const back: PathData = [
    ring(
      [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 50, y: 0 },
      ],
      false,
    ),
  ];

  // Turning straight back, a round join's arc is half a turn either way;
  // it went inward (1,000 px² of the 1,079) until `joint` took it round
  // the outside, ahead.
  it('a line turning straight back on itself (a 180° turn), round', () => {
    expectOutline(
      outlineStroke(lib, back, { width: 10, join: 'round', cap: 'round' }),
      { area: band(back, 10), tolerance: 1e-4, outsides: 1, holes: 0 },
    );
  });

  it('turning straight back, every join and end', () => {
    // The band, its two ends and the join at the turn as each is drawn.
    const disc = Math.PI * 25;
    const ends = { butt: 0, round: disc / 2, square: 50 };
    const turns = { round: disc / 2, miter: 0, bevel: 0 };
    for (const join of ['round', 'miter', 'bevel'] as const) {
      for (const cap of ['butt', 'round', 'square'] as const) {
        expectOutline(outlineStroke(lib, back, { width: 10, join, cap }), {
          area: 1_000 + ends[cap] + turns[join],
          tolerance: 1e-4,
          outsides: 1,
          holes: 0,
        });
      }
    }
  });

  // The stroke's one loop runs twice along the same edges here; paper 0.12
  // dropped edges lying on edges of the same path (as for the square wound
  // twice) and lost the part from 50 to 100. 0.16 keeps them.
  it('a line turning straight back on itself, sharp join past its limit', () => {
    // Past the limit a sharp join bevels: at a full turn, flat.
    expectOutline(
      outlineStroke(lib, back, { width: 10, join: 'miter', cap: 'butt' }),
      {
        area: 1_000,
        outsides: 1,
        holes: 0,
      },
    );
  });

  it('a curve with a cusp', () => {
    // B′(½) = 0: P3 = P0 + P1 − P2.
    const cusp: PathData = [
      {
        closed: false,
        points: [
          { x: 0, y: 0, out: { x: 100, y: 100 } },
          { x: 100, y: 0, in: { x: 0, y: 100 } },
        ],
      },
    ];
    // At a cusp inside a curve the pen (held across the path, as the
    // canvas and PDF stroke) turns over without sweeping round, so the
    // half disc there isn't stroked; the outline follows what the canvas
    // draws. Thick enough (40), the rest of the stroke covers it anyway.
    // Whether Illustrator's Outline Stroke rounds it is not checked here.
    const halfDisc = (width: number) => (Math.PI * (width / 2) ** 2) / 2;
    for (const width of [2, 10]) {
      expectOutline(
        outlineStroke(lib, cusp, { width, join: 'round', cap: 'round' }),
        {
          area: band(cusp, width) - halfDisc(width),
          tolerance: 1e-3,
          holes: 0,
        },
      );
    }
    expectOutline(
      outlineStroke(lib, cusp, { width: 40, join: 'round', cap: 'round' }),
      {
        area: band(cusp, 40),
        tolerance: 1e-3,
        holes: 0,
      },
    );
  });

  it('a stroke wider than its circle is round: no hole left', () => {
    const small = circle(0, 0, 5);
    expectOutline(
      outlineStroke(lib, small.path, { width: 20, join: 'round' }),
      {
        area: band(small.path, 20),
        tolerance: 1e-3,
        outsides: 1,
        holes: 0,
      },
    );
  });

  it('an open line crossing itself', () => {
    const eight: PathData = [
      ring(
        [
          { x: 0, y: 0 },
          { x: 100, y: 100 },
          { x: 100, y: 0 },
          { x: 0, y: 100 },
        ],
        false,
      ),
    ];
    expectOutline(
      outlineStroke(lib, eight, { width: 10, join: 'round', cap: 'round' }),
      { area: band(eight, 10), tolerance: 1e-4, outsides: 1 },
    );
  });

  it('a square’s stroke out at 300,000 px', () => {
    expectOutline(
      outlineStroke(lib, rect(300_000, 300_000, 300_100, 300_100).path, {
        width: 10,
        join: 'miter',
      }),
      { area: 110 * 110 - 90 * 90, outsides: 1, holes: 1 },
    );
  });
});

describe('G10: the Pathfinder', () => {
  const a = rect(0, 0, 100, 100);
  const b = rect(50, 50, 150, 150);
  const areas = (pieces: { path: PathData }[]) =>
    pieces.map(({ path }) => measure(path, 200).area);

  it('divide: three faces, each from the one on top there', () => {
    const pieces = pathfinder(lib, 'divide', [a, b]);
    expect(pieces).toHaveLength(3);
    expect(areas(pieces).sort((x, y) => x - y)).toEqual([2_500, 7_500, 7_500]);
    const middle = pieces.find(({ path }) => filledAt(path, { x: 75, y: 75 }));
    expect(middle?.from).toBe(1);
  });

  it('divide: identical shapes give one piece, touching ones two', () => {
    expect(pathfinder(lib, 'divide', [a, rect(0, 0, 100, 100)])).toHaveLength(
      1,
    );
    expect(pathfinder(lib, 'divide', [a, rect(100, 0, 200, 100)])).toHaveLength(
      2,
    );
    expect(
      pathfinder(lib, 'divide', [a, rect(100, 100, 200, 200)]),
    ).toHaveLength(2);
  });

  it('trim, merge, crop, minus back, outline', () => {
    expect(areas(pathfinder(lib, 'trim', [a, b]))).toEqual([7_500, 10_000]);
    expect(
      areas(pathfinder(lib, 'merge', [a, b], { keys: ['red', 'red'] })),
    ).toEqual([17_500]);
    expect(areas(pathfinder(lib, 'crop', [a, b]))).toEqual([2_500]);
    expect(areas(pathfinder(lib, 'minus_back', [a, b]))).toEqual([7_500]);
    expect(pathfinder(lib, 'outline', [a, b])).toHaveLength(3);
  });

  it('divide out at 300,000 px', () => {
    const pieces = pathfinder(lib, 'divide', [
      moved(a, 300_000, 300_000),
      moved(b, 300_000, 300_000),
    ]);
    expect(areas(pieces).sort((x, y) => x - y)).toEqual([2_500, 7_500, 7_500]);
  });

  it('divide 0.01 px squares', () => {
    const pieces = pathfinder(lib, 'divide', [
      rect(0, 0, 0.01, 0.01),
      rect(0.005, 0.005, 0.015, 0.015),
    ]);
    expect(pieces).toHaveLength(3);
  });

  it('a 300,000 px heptagon over itself turned 10⁻¹² rad: no slivers', () => {
    const heptagon = (turn: number) =>
      polygon(
        Array.from({ length: 7 }, (_, i) => ({
          x: 300_000 * Math.cos(turn + (i * 2 * Math.PI) / 7),
          y: 300_000 * Math.sin(turn + (i * 2 * Math.PI) / 7),
        })),
      );
    // Exact, paper leaves the overlap and three slivers under 10⁻¹⁷ px².
    expect(
      pathfinder(lib, 'divide', [heptagon(0.3), heptagon(0.3 + 1e-12)]),
    ).toHaveLength(1);
  });
});

/** Every piece there is after lines joined and points took regions away. */
function built(
  outlines: Outline[],
  { merge = [], erase = [] }: { merge?: PathXY[][]; erase?: PathXY[] },
) {
  const regions = atOnce(shapeRegions(lib, outlines));
  const { changed, made } = atOnce(
    buildShapes(lib, outlines, regions, {
      join: regionsOnLines(lib, regions, merge),
      take: regionsOnLines(
        lib,
        regions,
        erase.map((point) => [point]),
      ).flat(),
    }),
  );
  return [...changed.flatMap(({ path }) => (path ? [{ path }] : [])), ...made];
}

describe('G10: Shape Builder', () => {
  const a = rect(0, 0, 100, 100);
  const b = rect(50, 50, 150, 150);

  it('merging across every region: one shape', () => {
    const pieces = built([a, b], {
      merge: [
        [
          { x: 25, y: 25 },
          { x: 75, y: 75 },
          { x: 125, y: 125 },
        ],
      ],
    });
    expect(pieces).toHaveLength(1);
    expectOutline(pieces[0].path, { area: 17_500, outsides: 1, holes: 0 });
  });

  it('erasing the overlap: two L shapes', () => {
    const pieces = built([a, b], { erase: [{ x: 75, y: 75 }] });
    expect(pieces).toHaveLength(2);
    for (const { path } of pieces)
      expectOutline(path, { area: 7_500, outsides: 1 });
  });

  it('a stroke merges the regions between its points too', () => {
    const pieces = built([a, b], {
      merge: [
        [
          { x: 25, y: 25 },
          { x: 125, y: 125 },
        ],
      ],
    });
    expect(pieces).toHaveLength(1);
    expectOutline(pieces[0].path, { area: 17_500, outsides: 1, holes: 0 });
  });

  it('merging 0.01 px squares', () => {
    const pieces = built(
      [rect(0, 0, 0.01, 0.01), rect(0.005, 0.005, 0.015, 0.015)],
      {
        merge: [
          [
            { x: 0.002, y: 0.002 },
            { x: 0.012, y: 0.012 },
          ],
        ],
      },
    );
    expect(pieces).toHaveLength(1);
  });
});

describe('G10: the Knife', () => {
  /** The knife's cut is 0.02 px wide: a cut `length` long takes this much. */
  const cut = (length: number) => 0.02 * length;

  it('through two opposite corners of a square', () => {
    const [pieces] = knife(
      lib,
      [rect(0, 0, 100, 100)],
      [
        { x: -10, y: -10 },
        { x: 110, y: 110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    for (const path of pieces) {
      expectOutline(path, {
        area: 5_000 - cut(100 * Math.SQRT2) / 2,
        tolerance: 1e-6,
        outsides: 1,
      });
    }
  });

  it('through one corner and out the opposite edge', () => {
    const [pieces] = knife(
      lib,
      [rect(0, 0, 100, 100)],
      [
        { x: -20, y: -10 },
        { x: 220, y: 110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    const sizes = pieces
      .map((path) => measure(path, 200).area)
      .sort((x, y) => x - y);
    const along = Math.hypot(100, 50);
    expect(sizes[0]).toBeCloseTo(2_500 - cut(along) / 2, 3);
    expect(sizes[1]).toBeCloseTo(7_500 - cut(along) / 2, 3);
  });

  it('through a triangle’s apex', () => {
    const [pieces] = knife(
      lib,
      [
        polygon([
          { x: 0, y: 100 },
          { x: 50, y: 0 },
          { x: 100, y: 100 },
        ]),
      ],
      [
        { x: 50, y: -10 },
        { x: 50, y: 110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    for (const path of pieces) {
      expectOutline(path, {
        area: 2_500 - cut(100) / 2,
        tolerance: 1e-6,
        outsides: 1,
      });
    }
  });

  it('along an edge cuts nothing off', () => {
    const shape = rect(0, 0, 100, 100);
    const [pieces] = knife(
      lib,
      [shape],
      [
        { x: -10, y: 0 },
        { x: 110, y: 0 },
      ],
    );
    expect(pieces).toEqual([shape.path]);
  });

  it('a circle through its middle: two halves', () => {
    const [pieces] = knife(
      lib,
      [circle(50, 50, 50)],
      [
        { x: 50, y: -10 },
        { x: 50, y: 110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    for (const path of pieces) {
      expectOutline(path, {
        area: circleArea(50) / 2 - cut(100) / 2,
        tolerance: 1e-6,
        outsides: 1,
      });
    }
  });

  it('a square out at 300,000 px', () => {
    const [pieces] = knife(
      lib,
      [rect(300_000, 300_000, 300_100, 300_100)],
      [
        { x: 300_050, y: 299_990 },
        { x: 300_050, y: 300_110 },
      ],
    );
    expect(pieces).toHaveLength(2);
    for (const path of pieces) {
      expectOutline(path, { area: 5_000 - cut(100) / 2, tolerance: 1e-6 });
    }
  });

  it('a 1 px square through its middle', () => {
    const [pieces] = knife(
      lib,
      [rect(0, 0, 1, 1)],
      [
        { x: 0.5, y: -1 },
        { x: 0.5, y: 2 },
      ],
    );
    expect(pieces).toHaveLength(2);
  });
});

describe('G10: Simplify and Smooth', () => {
  /** The furthest the path's curves stray from a circle's edge. */
  const offCircle = (path: PathData, cx: number, cy: number, r: number) =>
    Math.max(
      ...polygonsOf(path, 64)
        .flat()
        .map((p) => Math.abs(Math.hypot(p.x - cx, p.y - cy) - r)),
    );

  const regular = (cx: number, cy: number, r: number, sides: number) =>
    Array.from({ length: sides }, (_, i) => ({
      x: cx + r * Math.cos((i * 2 * Math.PI) / sides),
      y: cy + r * Math.sin((i * 2 * Math.PI) / sides),
    }));

  it('a square with 400 points in a line: its four corners, the same area', () => {
    const points = [
      ...Array.from({ length: 100 }, (_, i) => ({ x: i, y: 0 })),
      ...Array.from({ length: 100 }, (_, i) => ({ x: 100, y: i })),
      ...Array.from({ length: 100 }, (_, i) => ({ x: 100 - i, y: 100 })),
      ...Array.from({ length: 100 }, (_, i) => ({ x: 0, y: 100 - i })),
    ];
    const result = simplifyPath(lib, [ring(points)], { tolerance: 0.5 });
    expectOutline(result, { area: 10_000, tolerance: 1e-6, outsides: 1 });
    expect(measure(result).points).toBe(4);
  });

  // Paper's simplify of a closed path (0.12 and 0.16 alike) fits from the
  // last point round to the second and cuts the ends off, so the closing
  // curve has handles from two fits: 4.45 px off at the seam for 0.5 px
  // asked. We fit it as an open run from the first point round to it, and
  // make the seam smooth.
  it('a 360-gon of radius 100: a few curves within the tolerance', () => {
    const result = simplifyPath(lib, [ring(regular(0, 0, 100, 360))], {
      tolerance: 0.5,
    });
    expect(measure(result).finite).toBe(true);
    expect(measure(result).points).toBeLessThanOrEqual(16);
    expect(offCircle(result, 0, 0, 100)).toBeLessThanOrEqual(0.5);
  });

  it('an open half of it stays within the tolerance', () => {
    const result = simplifyPath(
      lib,
      [ring(regular(0, 0, 100, 360).slice(0, 180), false)],
      {
        tolerance: 0.5,
      },
    );
    expect(measure(result).points).toBeLessThanOrEqual(8);
    expect(offCircle(result, 0, 0, 100)).toBeLessThanOrEqual(0.5);
  });

  it('the same out at 300,000 px', () => {
    const result = simplifyPath(
      lib,
      [ring(regular(300_000, 300_000, 100, 360))],
      {
        tolerance: 0.5,
      },
    );
    expect(measure(result).points).toBeLessThanOrEqual(16);
    expect(offCircle(result, 300_000, 300_000, 100)).toBeLessThanOrEqual(0.5);
  });

  // Nothing came back while the tolerance had a floor of 0.01 px, and
  // paper's error is squared (0.001 asked let it stray 0.03 px): now the
  // floor is a millionth of the path's size and we ask paper for 0.001².
  it('a 64-gon of radius 0.05 px within 0.001 px', () => {
    const result = simplifyPath(lib, [ring(regular(0, 0, 0.05, 64))], {
      tolerance: 0.001,
    });
    expect(result[0].points.length).toBeGreaterThan(3);
    expect(offCircle(result, 0, 0, 0.05)).toBeLessThanOrEqual(0.0012);
  });

  it('an open half of it within 0.001 px, as the same 1,000 times bigger', () => {
    const half = (r: number, tolerance: number) =>
      simplifyPath(lib, [ring(regular(0, 0, r, 64).slice(0, 32), false)], {
        tolerance,
      });
    const small = half(0.05, 0.001);
    expect(small[0].points.length).toBeGreaterThan(2);
    expect(offCircle(small, 0, 0, 0.05)).toBeLessThanOrEqual(0.001);
    expect(small[0].points.length).toBe(half(50, 1)[0].points.length);
  });

  it('within the tolerance asked, not its square root', () => {
    // A 0.1 px tolerance on a 100 px half circle: paper's own error is
    // squared, so asked as it is, it would stray up to 0.32 px.
    const result = simplifyPath(
      lib,
      [ring(regular(0, 0, 100, 360).slice(0, 180), false)],
      { tolerance: 0.1 },
    );
    expect(offCircle(result, 0, 0, 100)).toBeLessThanOrEqual(0.1);
  });

  it('smooth passes through every point it had', () => {
    const points = star(100, 100, 100, 40);
    const result = smoothPath(lib, [ring(points)]);
    expect(measure(result).finite).toBe(true);
    expect(result[0].points.map(({ x, y }) => ({ x, y }))).toEqual(points);
    expect(result[0].points.every((p) => p.in && p.out)).toBe(true);
  });

  it('smooth with a point twice over: no NaN', () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    const result = smoothPath(lib, [ring(points)]);
    expect(measure(result).finite).toBe(true);
  });
});
