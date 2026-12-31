import { describe, expect, it } from 'vitest';

import type { Area, AreaPart } from '../../../src/core/area/area';
import { areaHolds } from '../../../src/core/area/area-holds';

const area = (...parts: AreaPart[]): Area => ({
  parts,
  feather: 0,
  invert: false,
});
const box = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };

describe('whether a point is in a selection of outlines', () => {
  it('goes by the shapes, added, taken away and crossed in order', () => {
    const ring = area(
      { op: 'add', shape: { kind: 'rect', rect: box } },
      {
        op: 'subtract',
        shape: {
          kind: 'ellipse',
          rect: { x: 0.3, y: 0.3, width: 0.2, height: 0.2 },
        },
      },
    );
    expect(areaHolds(ring, 0.25, 0.25)).toBe(true);
    expect(areaHolds(ring, 0.4, 0.4)).toBe(false);
    // In the ellipse's box, not in it.
    expect(areaHolds(ring, 0.31, 0.31)).toBe(true);
    expect(areaHolds(ring, 0.7, 0.4)).toBe(false);
    expect(areaHolds({ ...ring, invert: true }, 0.4, 0.4)).toBe(true);
    const kept = area(
      { op: 'add', shape: { kind: 'area', area: { ...ring, invert: true } } },
      { op: 'intersect', shape: { kind: 'rect', rect: box } },
    );
    expect(areaHolds(kept, 0.4, 0.4)).toBe(true);
    expect(areaHolds(kept, 0.9, 0.9)).toBe(false);
  });

  it('fills a lasso round itself, twice round too, and follows its curves', () => {
    const lasso = (points: object[]): AreaPart => ({
      op: 'add',
      shape: { kind: 'lasso', path: [{ closed: true, points } as never] },
    });
    // A star of five points in one stroke: its middle is gone round twice.
    const star = area(
      lasso(
        [0, 2, 4, 1, 3].map((i) => ({
          x: 0.5 + 0.4 * Math.sin((i * 2 * Math.PI) / 5),
          y: 0.5 - 0.4 * Math.cos((i * 2 * Math.PI) / 5),
        })),
      ),
    );
    expect(areaHolds(star, 0.5, 0.5)).toBe(true);
    expect(areaHolds(star, 0.5, 0.15)).toBe(true);
    expect(areaHolds(star, 0.3, 0.2)).toBe(false);
    // A line, bulging down by its handles.
    const bow = area(
      lasso([
        { x: 0.2, y: 0.5, out: { x: 0.2, y: 0.9 } },
        { x: 0.8, y: 0.5, in: { x: 0.8, y: 0.9 } },
      ]),
    );
    expect(areaHolds(bow, 0.5, 0.75)).toBe(true);
    expect(areaHolds(bow, 0.5, 0.85)).toBe(false);
    expect(areaHolds(bow, 0.5, 0.45)).toBe(false);
  });
});
