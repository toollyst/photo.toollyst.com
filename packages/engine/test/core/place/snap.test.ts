import { describe, expect, it } from 'vitest';

import {
  gridLines,
  type SnapScene,
  slantAcross,
  snapPoint,
  snapRect,
} from '../../../src/core/place/snap';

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

  it('lands an edge on a text’s baseline, not only on its box', () => {
    const letters = [
      {
        box: { x: 100, y: 200, width: 300, height: 90 },
        x: [100, 400],
        y: [200, 230, 270],
      },
    ];
    const snapped = snapRect(
      { x: 600, y: 223, width: 60, height: 50 },
      { canvas, letters },
      5,
    );
    expect(snapped.dy).toBe(-3);
    expect(snapped.lines).toEqual([
      { axis: 'y', at: 270, from: 100, to: 660, kind: 'letters' },
    ]);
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

describe('guides on a slant', () => {
  const scene: SnapScene = {
    canvas: { width: 1000, height: 1000 },
    slants: [{ x: 500, y: 500, angle: 45 }],
  };
  const off = ({ x, y }: { x: number; y: number }) => Math.abs(x - y);

  it('a corner of a box lands on one by the shortest way', () => {
    // Its top right corner is 4 px across from the line.
    const box = { x: 197, y: 303, width: 110, height: 60 };
    const landed = snapRect(box, scene, 6);
    expect(landed.dx).toBeCloseTo(-2, 6);
    expect(landed.dy).toBeCloseTo(2, 6);
    const corner = { x: 307 + landed.dx, y: 303 + landed.dy };
    expect(off(corner)).toBeCloseTo(0, 6);
    expect(landed.slants).toHaveLength(1);
    expect(snapRect({ ...box, x: 180 }, scene, 6)).toMatchObject({
      dx: 0,
      dy: 0,
    });
  });

  it('landed on a guide too, it is where the two cross', () => {
    const guides = [{ axis: 'x' as const, at: 300 }];
    const landed = snapPoint({ x: 298, y: 304 }, { ...scene, guides }, 6);
    expect(landed.dx).toBeCloseTo(2, 6);
    expect(landed.dy).toBeCloseTo(-4, 6);
    expect(landed.lines).toHaveLength(1);
    expect(landed.slants).toHaveLength(1);
  });

  it('a side pulled alone has no corner to land; the corner pulled has', () => {
    const box = { x: 100, y: 100, width: 203, height: 200 };
    expect(snapRect(box, scene, 6, { x: [1], y: [] }).slants).toBeUndefined();
    const { dx, dy } = snapRect(box, scene, 6, { x: [1], y: [1] });
    expect(303 + dx).toBeCloseTo(300 + dy, 6);
  });

  it('goes past the canvas on both sides, whichever way it runs', () => {
    for (const angle of [1, 30, 89, -45]) {
      const [a, b] = slantAcross({ x: 900, y: 20, angle }, scene.canvas);
      const past = ({ x, y }: { x: number; y: number }) =>
        x < 0 || x > 1000 || y < 0 || y > 1000;
      expect([past(a), past(b)]).toEqual([true, true]);
    }
  });
});
