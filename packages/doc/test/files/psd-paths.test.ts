import { pathHolds } from '@photo/engine';
import paper from 'paper/dist/paper-core.js';
import { describe, expect, it } from 'vitest';

import {
  hasBuiltPaths,
  type PsdFile,
  psdLayers,
  withPlainPaths,
} from '../../src';

/*
 * Vector masks built of several shapes, worked out into one outline: what
 * is inside is asked at points, as Photoshop's own pictures of the same
 * shapes have them (`psdtools__path-operations_*`).
 */

const square = (x: number, y: number, size: number, operation?: string) => ({
  open: false,
  ...(operation ? { operation } : {}),
  fillRule: 'even-odd',
  knots: [
    [x, y],
    [x + size, y],
    [x + size, y + size],
    [x, y + size],
  ].map(([a, b]) => ({ linked: false, points: [a, b, a, b, a, b] })),
});

type Path = ReturnType<typeof square>;

const shapeOf = (
  paths: Path[],
  more: Record<string, unknown> = {},
  mask: Record<string, unknown> = {},
) =>
  ({
    width: 100,
    height: 100,
    children: [
      {
        name: 'Shape',
        vectorFill: { type: 'color', color: { r: 255, g: 0, b: 0 } },
        vectorMask: { paths, ...mask },
        ...more,
      },
    ],
  }) as unknown as PsdFile;

/** Whether the worked-out shape covers each point of the file. */
function covers(psd: PsdFile, points: [number, number][]) {
  const made = withPlainPaths(psd, paper as never);
  const { steps, skipped } = psdLayers(made, { name: 'f', assets: {} });
  expect(skipped).toEqual([]);
  const { values } = steps.find((s) => s.toolId === 'layer:path') as never as {
    values: {
      path: Parameters<typeof pathHolds>[0];
      fillRule: 'evenodd';
      placement: { x: number; y: number; width: number; height: number };
    };
  };
  const { x, y, width, height } = values.placement;
  return points.map(([px, py]) =>
    pathHolds(
      values.path,
      { x: (px / 100 - x) / width, y: (py / 100 - y) / height },
      values.fillRule,
    ),
  );
}

// Two squares crossing at 30–50: in the first, in both, in the second, in neither.
const SPOTS: [number, number][] = [
  [15, 15],
  [40, 40],
  [65, 65],
  [90, 90],
];

describe('a vector mask built of several shapes', () => {
  it.each([
    ['combine', 'combine', [true, true, true, false]],
    ['combine', 'subtract', [true, false, false, false]],
    ['combine', 'intersect', [false, true, false, false]],
    ['combine', 'exclude', [true, false, true, false]],
    // The first taken away is taken from everything.
    ['subtract', 'subtract', [false, false, false, true]],
    ['intersect', 'intersect', [false, true, false, false]],
    ['exclude', 'exclude', [true, false, true, false]],
  ])('%s, then %s', (first, second, want) => {
    const psd = shapeOf([
      square(10, 10, 40, first),
      square(30, 30, 40, second),
    ]);
    expect(hasBuiltPaths(psd)).toBe(true);
    expect(covers(psd, SPOTS)).toEqual(want);
  });

  it('a subpath that names nothing is part of the one before', () => {
    const ring = [square(10, 10, 80, 'combine'), square(30, 30, 40)];
    // One component is an outline by its own fill rule already.
    expect(hasBuiltPaths(shapeOf(ring))).toBe(false);
    expect(
      covers(shapeOf(ring), [
        [20, 20],
        [50, 50],
      ]),
    ).toEqual([true, false]);
    const cut = [
      square(0, 0, 100, 'combine'),
      { ...ring[0], operation: 'subtract' },
      ring[1],
    ];
    expect(
      covers(shapeOf(cut), [
        [5, 5],
        [20, 20],
        [50, 50],
      ]),
    ).toEqual([true, false, true]);
  });

  it('a shape turned inside out covers the rest', () => {
    const psd = shapeOf([square(10, 10, 40, 'combine')], {}, { invert: true });
    expect(
      covers(psd, [
        [20, 20],
        [80, 80],
      ]),
    ).toEqual([false, true]);
  });

  it('a mask nothing is left of hides everything; a shape draws nothing', () => {
    const none = [square(10, 10, 20, 'combine'), square(0, 0, 50, 'subtract')];
    const hidden = withPlainPaths(
      shapeOf(none, { vectorFill: undefined }),
      paper as never,
    ).children?.[0].vectorMask;
    expect(hidden?.invert).toBe(true);
    expect(hidden?.paths).toHaveLength(1);
    const shape = withPlainPaths(shapeOf(none), paper as never);
    expect(shape.children?.[0].vectorFill).toBeUndefined();
  });

  it('worked into one, a shape still says how it began', () => {
    const cut = [square(0, 0, 50, 'subtract'), square(20, 20, 50, 'subtract')];
    const [made] = withPlainPaths(shapeOf(cut), paper as never).children ?? [];
    expect(made.vectorMask?.paths[0].operation).toBe('subtract');
  });

  it('lines with open ends stay lines', () => {
    const line = { ...square(10, 10, 20, 'combine'), open: true };
    const stroked = { vectorStroke: { strokeEnabled: true } };
    expect(
      hasBuiltPaths(shapeOf([line, square(50, 50, 20, 'combine')], stroked)),
    ).toBe(false);
  });
});
