import { describe, expect, it } from 'vitest';

import {
  edgeAt,
  faceAt,
  livePaintGraph,
  normalizeLivePaints,
  paintedFaces,
  pathHolds,
  strokedEdges,
} from '../../../src/core/path/live-paint';
import type { PathData, Subpath } from '../../../src/core/path/vector-path';

const K = 0.5523;

/** A circle as four curves. */
function circle(cx: number, cy: number, r: number): Subpath {
  const k = r * K;
  return {
    closed: true,
    points: [
      {
        x: cx,
        y: cy - r,
        in: { x: cx - k, y: cy - r },
        out: { x: cx + k, y: cy - r },
      },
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
    ],
  };
}

const square = (x: number, y: number, side: number): Subpath => ({
  closed: true,
  points: [
    { x, y },
    { x: x + side, y },
    { x: x + side, y: y + side },
    { x, y: y + side },
  ],
});

const line = (x1: number, y1: number, x2: number, y2: number): Subpath => ({
  closed: false,
  points: [
    { x: x1, y: y1 },
    { x: x2, y: y2 },
  ],
});

const scaled = (path: PathData, by: number): PathData =>
  path.map(({ closed, points }) => ({
    closed,
    points: points.map((p) => ({
      x: p.x * by,
      y: p.y * by,
      ...(p.in ? { in: { x: p.in.x * by, y: p.in.y * by } } : {}),
      ...(p.out ? { out: { x: p.out.x * by, y: p.out.y * by } } : {}),
    })),
  }));

describe('livePaintGraph', () => {
  it('finds one face and one closed edge in a circle', () => {
    const graph = livePaintGraph([circle(0, 0, 1)]);
    expect(graph.faces).toHaveLength(1);
    expect(graph.faces[0].area).toBeCloseTo(Math.PI, 1);
    expect(graph.edges).toHaveLength(1);
    expect(graph.edges[0].path.closed).toBe(true);
    // The face is the circle on its curves, not a polygon.
    expect(graph.faces[0].path[0].points.some((p) => p.in || p.out)).toBe(true);
  });

  it('cuts a square in two where a line crosses it, its loose ends edges too', () => {
    const graph = livePaintGraph([square(0, 0, 2), line(-1, 1, 3, 1)]);
    expect(graph.faces).toHaveLength(2);
    expect(graph.faces.map((face) => face.area).sort()).toEqual([
      expect.closeTo(2, 5),
      expect.closeTo(2, 5),
    ]);
    // Two halves of the square, the line inside, two loose ends.
    expect(graph.edges).toHaveLength(5);
    const top = faceAt(graph, { x: 1, y: 0.5 });
    const bottom = faceAt(graph, { x: 1, y: 1.5 });
    expect(top).toBeGreaterThanOrEqual(0);
    expect(bottom).toBeGreaterThanOrEqual(0);
    expect(top).not.toBe(bottom);
    expect(faceAt(graph, { x: 5, y: 5 })).toBe(-1);
  });

  it('finds the three faces of two overlapping circles', () => {
    const graph = livePaintGraph([circle(0, 0, 1), circle(1, 0, 1)]);
    expect(graph.faces).toHaveLength(3);
    const middle = faceAt(graph, { x: 0.5, y: 0 });
    const left = faceAt(graph, { x: -0.5, y: 0 });
    const right = faceAt(graph, { x: 1.5, y: 0 });
    expect(new Set([middle, left, right]).size).toBe(3);
    // The lens where they overlap.
    const lens = 2 * (Math.PI / 3) - Math.sqrt(3) / 2;
    expect(graph.faces[middle].area).toBeCloseTo(lens, 2);
    // Four arcs between the two crossings.
    expect(graph.edges).toHaveLength(4);
  });

  it('gives a shape around another a hole', () => {
    const graph = livePaintGraph([square(0, 0, 4), circle(2, 2, 1)]);
    expect(graph.faces).toHaveLength(2);
    const ring = faceAt(graph, { x: 0.5, y: 0.5 });
    const disc = faceAt(graph, { x: 2, y: 2 });
    expect(ring).not.toBe(disc);
    expect(graph.faces[ring].path).toHaveLength(2);
    expect(graph.faces[ring].area).toBeCloseTo(16 - Math.PI, 1);
    // A point well inside the ring is not in the hole.
    const inside = graph.faces[ring].inside;
    expect(faceAt(graph, inside)).toBe(ring);
  });

  it('keeps an edge two squares share once', () => {
    const graph = livePaintGraph([square(0, 0, 1), square(1, 0, 1)]);
    expect(graph.faces).toHaveLength(2);
    // Each square's other three sides, and the side they share.
    expect(graph.edges).toHaveLength(3);
  });

  it('finds the nine faces of a tic-tac-toe in a square', () => {
    const graph = livePaintGraph([
      square(0, 0, 3),
      line(1, 0, 1, 3),
      line(2, 0, 2, 3),
      line(0, 1, 3, 1),
      line(0, 2, 3, 2),
    ]);
    expect(graph.faces).toHaveLength(9);
    for (const face of graph.faces) expect(face.area).toBeCloseTo(1, 5);
  });

  it('closes a gap only when asked to', () => {
    // A square's outline with its last side short of the start.
    const open: Subpath = {
      closed: false,
      points: [
        { x: 0.05, y: 0 },
        { x: 4, y: 0 },
        { x: 4, y: 4 },
        { x: 0, y: 4 },
        { x: 0, y: 0.1 },
      ],
    };
    expect(livePaintGraph([open]).faces).toHaveLength(0);
    expect(livePaintGraph([open], { gap: 0.05 }).faces).toHaveLength(0);
    const closed = livePaintGraph([open], { gap: 0.2 });
    expect(closed.faces).toHaveLength(1);
    expect(closed.faces[0].area).toBeCloseTo(16, 0);
    // The gap is no edge to stroke.
    expect(closed.edges).toHaveLength(1);
  });

  it('closes the gap between a line and a shape it stops short of', () => {
    const graph = livePaintGraph([square(0, 0, 2), line(1, 0.05, 1, 1.95)], {
      gap: 0.1,
    });
    expect(graph.faces).toHaveLength(2);
  });

  it('finds the same faces in a drawing scaled', () => {
    const drawing = [circle(0, 0, 1), circle(1, 0, 1), line(-2, 0, 3, 0)];
    const small = livePaintGraph(drawing);
    const big = livePaintGraph(scaled(drawing, 1000));
    expect(small.faces).toHaveLength(6);
    expect(big.faces).toHaveLength(6);
    expect(big.edges).toHaveLength(small.edges.length);
  });

  it('takes lines that partly lie over each other as one', () => {
    const graph = livePaintGraph([square(0, 0, 2), square(2, 1, 2)]);
    expect(graph.faces).toHaveLength(2);
    for (const face of graph.faces) expect(face.area).toBeCloseTo(4, 5);
  });

  it('finds a ring between circles one inside the other', () => {
    const graph = livePaintGraph([circle(0, 0, 2), circle(0, 0, 1)]);
    expect(graph.faces).toHaveLength(2);
    const ring = faceAt(graph, { x: 1.5, y: 0 });
    expect(graph.faces[ring].area).toBeCloseTo(3 * Math.PI, 1);
    // Its hole runs the other way: faces of a color fill together, nonzero.
    const [outer, hole] = graph.faces[ring].polygons;
    const area = (poly: { x: number; y: number }[]) =>
      poly.reduce((sum, a, i) => {
        const b = poly[(i + 1) % poly.length];
        return sum + a.x * b.y - b.x * a.y;
      }, 0);
    expect(Math.sign(area(outer))).toBe(-Math.sign(area(hole)));
  });

  it('works through many crossing curves in good time', () => {
    const drawing: PathData = [];
    for (let i = 0; i < 6; i++) {
      for (let j = 0; j < 6; j++) drawing.push(circle(i, j, 0.7));
    }
    const started = performance.now();
    const graph = livePaintGraph(drawing);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(graph.faces.length).toBeGreaterThan(36 * 3);
    // Every face has a point inside it that finds it again.
    for (const [i, face] of graph.faces.entries()) {
      expect(faceAt(graph, face.inside)).toBe(i);
    }
  });

  it('cuts a path where it crosses itself', () => {
    // A bow tie: one closed path crossing itself once.
    const bow: Subpath = {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 2, y: 2 },
        { x: 2, y: 0 },
        { x: 0, y: 2 },
      ],
    };
    expect(livePaintGraph([bow]).faces).toHaveLength(2);
  });
});

describe('painting faces and edges', () => {
  const graph = livePaintGraph([circle(0, 0, 1), circle(1, 0, 1)]);

  it('fills each face with the last color kept inside it', () => {
    const colors = paintedFaces(graph, [
      { x: 0.5, y: 0, color: '#ff0000' },
      { x: -0.5, y: 0, color: '#00ff00' },
      { x: 0.5, y: 0.1, color: '#0000ff' },
      { x: 9, y: 9, color: '#ffffff' },
    ]);
    expect(colors.size).toBe(2);
    expect(colors.get(faceAt(graph, { x: 0.5, y: 0 }))).toBe('#0000ff');
    expect(colors.get(faceAt(graph, { x: -0.5, y: 0 }))).toBe('#00ff00');
  });

  it('strokes the edge nearest a point, others as the layer does', () => {
    const edge = edgeAt(graph, { x: -1, y: 0 }, 0.1);
    expect(edge).toBeGreaterThanOrEqual(0);
    expect(edgeAt(graph, { x: -3, y: 0 }, 0.1)).toBe(-1);
    const strokes = strokedEdges(
      graph,
      [{ x: -1, y: 0, color: '#ff0000', width: 0 }],
      { color: '#000000', width: 1 },
      0.1,
    );
    expect(strokes[edge]).toBeNull();
    expect(
      strokes.filter((stroke) => stroke?.color === '#000000'),
    ).toHaveLength(3);
  });

  it('keeps only valid colors at points', () => {
    expect(
      normalizeLivePaints(
        [
          { x: 0.5, y: 0.5, color: '#ff0000', width: 2 },
          { x: 'a', y: 0, color: '#ff0000' },
          { x: 0, y: 0, color: 'red' },
          null,
        ],
        false,
      ),
    ).toEqual([{ x: 0.5, y: 0.5, color: '#ff0000' }]);
    // An edge as wide as Illustrator's 1000 pt stroke (RT-180; was 10), and
    // wider still where a crop made it a larger share (S-28).
    expect(
      normalizeLivePaints([{ x: 0, y: 0, color: '#000000', width: 30 }], true),
    ).toEqual([{ x: 0, y: 0, color: '#000000', width: 30 }]);
    expect(
      normalizeLivePaints([{ x: 0, y: 0, color: '#000000', width: 300 }], true),
    ).toEqual([{ x: 0, y: 0, color: '#000000', width: 300 }]);
  });
});

describe('pathHolds', () => {
  it('follows the curves and the fill rule', () => {
    expect(pathHolds([circle(0, 0, 1)], { x: 0.9, y: 0 })).toBe(true);
    expect(pathHolds([circle(0, 0, 1)], { x: 0.75, y: 0.75 })).toBe(false);
    const ring = [square(0, 0, 4), square(1, 1, 2)];
    expect(pathHolds(ring, { x: 2, y: 2 }, 'evenodd')).toBe(false);
    expect(pathHolds(ring, { x: 2, y: 2 }, 'nonzero')).toBe(true);
  });
});
