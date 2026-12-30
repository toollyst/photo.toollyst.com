import { describe, expect, it } from 'vitest';

import { gridLines, snapPoint, snapRect } from '../../src/core/snap';

const canvas = { width: 1000, height: 600 };

describe('snapping', () => {
  it('lands an edge on a guide near it, and says where', () => {
    const snapped = snapRect(
      { x: 203, y: 100, width: 100, height: 50 },
      { canvas, guides: [{ axis: 'x', at: 200 }] },
      5,
    );
    expect(snapped.dx).toBe(-3);
    expect(snapped.dy).toBe(0);
    expect(snapped.lines).toEqual([
      { axis: 'x', at: 200, from: 0, to: 600, kind: 'guide' },
    ]);
    // Too far: no move.
    const far = snapRect(
      { x: 210, y: 100, width: 100, height: 50 },
      { canvas, guides: [{ axis: 'x', at: 200 }] },
      5,
    );
    expect(far).toEqual({ dx: 0, dy: 0, lines: [], gaps: [] });
  });

  it('lands middles on the canvas’s and edges on another object’s', () => {
    const snapped = snapRect(
      { x: 448, y: 402, width: 100, height: 50 },
      { canvas, objects: [{ x: 100, y: 450, width: 80, height: 80 }] },
      5,
    );
    // Its middle on the canvas's (500), its bottom on the object's top… or
    // its top on the object's top less: the nearest wins.
    expect(snapped.dx).toBe(2);
    expect(snapped.dy).toBe(-2);
    expect(snapped.lines.map((line) => line.kind).sort()).toEqual([
      'canvas',
      'object',
    ]);
    const level = snapped.lines.find((line) => line.axis === 'y');
    expect(level).toMatchObject({ at: 450, from: 100, to: 548 });
  });

  it('a guide wins over the grid when as near', () => {
    const snapped = snapRect(
      { x: 52, y: 0, width: 10, height: 10 },
      {
        canvas,
        guides: [{ axis: 'x', at: 50 }],
        grid: { every: 100, subdivisions: 2 },
      },
      5,
    );
    expect(snapped.dx).toBe(-2);
    expect(snapped.lines[0]).toMatchObject({ kind: 'guide' });
    const grid = snapRect(
      { x: 148, y: 0, width: 10, height: 10 },
      { canvas, grid: { every: 100, subdivisions: 2 } },
      5,
    );
    expect(grid.dx).toBe(2);
  });

  it('spaces a box evenly between two others, or as two others are spaced', () => {
    const objects = [
      { x: 0, y: 100, width: 100, height: 100 },
      { x: 300, y: 100, width: 100, height: 100 },
    ];
    // Between them, a hair off the middle: equal room on both sides.
    const between = snapRect(
      { x: 147, y: 120, width: 100, height: 60 },
      { canvas: { width: 5000, height: 5000 }, objects },
      5,
    );
    expect(between.dx).toBe(3);
    expect(between.gaps).toEqual([
      { axis: 'x', from: 100, to: 150, at: 150 },
      { axis: 'x', from: 250, to: 300, at: 150 },
    ]);
    // After the second, 200 apart as the first two are.
    const after = snapRect(
      { x: 597, y: 120, width: 100, height: 60 },
      { canvas: { width: 5000, height: 5000 }, objects },
      5,
    );
    expect(after.dx).toBe(3);
    expect(after.gaps).toContainEqual({
      axis: 'x',
      from: 400,
      to: 600,
      at: 150,
    });
  });

  it('points snap by themselves; a grid’s lines', () => {
    expect(snapPoint({ x: 498, y: 3 }, { canvas }, 4)).toMatchObject({
      dx: 2,
      dy: -3,
    });
    expect(gridLines({ every: 300, subdivisions: 2 }, canvas)).toEqual({
      x: [0, 150, 300, 450, 600, 750, 900],
      y: [0, 150, 300, 450, 600],
      major: 300,
    });
  });

  it('lands only the side that is pulled, and keeps no spaces with it', () => {
    const objects = [
      { x: 100, y: 100, width: 100, height: 100 },
      { x: 300, y: 100, width: 100, height: 100 },
    ];
    // Its left is on the canvas's middle nearly; only its right is pulled.
    const box = { x: 502, y: 100, width: 197, height: 100 };
    const scene = { canvas: { width: 1000, height: 800 }, objects };
    expect(snapRect(box, scene, 6, { x: [1], y: [] })).toMatchObject({
      dx: 0,
      dy: 0,
      gaps: [],
    });
    const pulled = { x: 440, y: 100, width: 57, height: 100 };
    expect(snapRect(pulled, scene, 6, { x: [1], y: [] })).toMatchObject({
      dx: 3,
      lines: [{ axis: 'x', at: 500 }],
      gaps: [],
    });
  });
});
