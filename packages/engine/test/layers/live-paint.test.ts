import { describe, expect, it } from 'vitest';

import { livePaintLayout } from '../../src/layers/live-paint/graph';
import { livePaint } from '../../src/layers/live-paint/spec';
import { livePaintVector } from '../../src/layers/live-paint/vector';
import type { VectorTracer } from '../../src/layers/vector';
import { PdfVectors } from '../../src/pdf/vectors';
import { defaultsOf, normalizeValue } from '../../src/schema';
import { svgIds, vectorMarkup } from '../../src/svg/vectors';
import { layerDrawing } from '../../src/vector/drawing';

/** What a mark traces: its calls' numbers, rounded. */
function traced(trace: (to: VectorTracer) => void): number[] {
  const numbers: number[] = [];
  const take =
    () =>
    (...args: number[]) => {
      numbers.push(...args.map((n) => Math.round(n * 100) / 100));
    };
  trace({
    moveTo: take(),
    lineTo: take(),
    bezierCurveTo: take(),
    closePath: () => {},
    rect: take(),
    ellipse: take(),
    arc: take(),
    arcTo: take(),
    quadraticCurveTo: take(),
  } as unknown as VectorTracer);
  return numbers;
}

const props = () => defaultsOf(livePaint.props) as Record<string, unknown>;

describe('a Live Paint layer', () => {
  it('fills its faces by color and strokes its edges', () => {
    const { marks } = livePaintVector.draw(props(), {
      width: 1000,
      height: 500,
    });
    const fills = marks.filter((mark) => mark.fill.type === 'color');
    expect(fills.map((mark) => mark.fill)).toEqual([
      { type: 'color', color: '#f59e0b' },
      { type: 'color', color: '#ef4444' },
      { type: 'color', color: '#3b82f6' },
    ]);
    const strokes = marks.filter((mark) => mark.stroke);
    expect(strokes).toHaveLength(1);
    // 0.3% of the shorter side.
    expect(strokes[0].stroke?.width).toBeCloseTo(1.5, 5);
  });

  it('finds the same faces at any size: a preview draws as the full size does', () => {
    const big = livePaintVector.draw(props(), { width: 2000, height: 1000 });
    const small = livePaintVector.draw(props(), { width: 500, height: 250 });
    expect(big.marks).toHaveLength(small.marks.length);
    big.marks.forEach((mark, i) => {
      const a = traced(mark.trace);
      const b = traced(small.marks[i].trace);
      expect(a).toHaveLength(b.length);
      a.forEach((n, k) => {
        expect(n / 4).toBeCloseTo(b[k], 1);
      });
    });
  });

  it('keeps one color for a face painted twice, the last', () => {
    const values = {
      ...props(),
      fills: [
        { x: 0.5, y: 0.5, color: '#ef4444' },
        { x: 0.52, y: 0.45, color: '#22c55e' },
      ],
    };
    const { marks } = livePaintVector.draw(values, { width: 800, height: 800 });
    expect(
      marks
        .filter((mark) => mark.fill.type === 'color')
        .map((mark) => mark.fill),
    ).toEqual([{ type: 'color', color: '#22c55e' }]);
  });

  it('hides an edge stroked with no width, the rest as the layer says', () => {
    const image = { width: 800, height: 800 };
    const { graph, toBox } = livePaintLayout(props(), image);
    expect(graph.faces).toHaveLength(3);
    expect(graph.edges).toHaveLength(4);
    const hidden = toBox(graph.edges[0].mid);
    const { marks } = livePaintVector.draw(
      {
        ...props(),
        fills: [],
        edges: [{ ...hidden, color: '#000000', width: 0 }],
      },
      image,
    );
    expect(marks).toHaveLength(1);
    // Three of the four arcs left: each a move and its curves.
    const moves = traced(marks[0].trace);
    expect(moves.length).toBeLessThan(
      traced(
        livePaintVector.draw({ ...props(), fills: [] }, image).marks[0].trace,
      ).length,
    );
  });

  it('closes a gap when asked to', () => {
    const open = [
      {
        closed: false,
        points: [
          { x: 0.02, y: 0 },
          { x: 1, y: 0 },
          { x: 1, y: 1 },
          { x: 0, y: 1 },
          { x: 0, y: 0.02 },
        ],
      },
    ];
    const image = { width: 1000, height: 1000 };
    const at = (gap: number) =>
      livePaintLayout(
        {
          ...props(),
          path: open,
          placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
          gap,
        },
        image,
      ).graph.faces.length;
    // The ends are 2.8% of the box apart: 1.4% of the picture.
    expect(at(0)).toBe(0);
    expect(at(1)).toBe(0);
    expect(at(2)).toBe(1);
  });

  it('goes in an SVG and a PDF as vectors, its faces and edges', () => {
    const image = { width: 400, height: 200 };
    const markup = vectorMarkup('live-paint', props(), image, svgIds()) ?? '';
    for (const color of ['#f59e0b', '#ef4444', '#3b82f6']) {
      expect(markup).toContain(`fill="${color}"`);
    }
    expect(markup).toContain('stroke="#000000"');
    // Curves, not a polygon.
    expect(markup).toMatch(/ C /);
    const layer = layerDrawing('live-paint', props(), image);
    if (!layer) throw new Error('no drawing');
    const content = new PdfVectors().part(
      { layers: [layer], board: null },
      image,
    );
    // Filled nonzero (f), curves (c), and the edges stroked (S).
    expect(content).toMatch(/ c\n/);
    expect(content).toMatch(/\nf\b/);
    expect(content).toMatch(/\nS\b/);
  });
});

describe('faces filled with more than a color', () => {
  const props = (fills: unknown[]) => materializeProps({ fills, edgeWidth: 0 });
  const materializeProps = (given: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(livePaint.props).map(([key, each]) => [
        key,
        normalizeValue(each, given[key] ?? each.default),
      ]),
    ) as Record<string, unknown>;

  it('keeps what a gradient or a pattern uses, and nothing of a plain color', () => {
    const [plain, graded, dotted] = props([
      { x: 0.1, y: 0.5, color: '#ff0000', fill: { fillStyle: 'solid' } },
      {
        x: 0.5,
        y: 0.5,
        color: '#ff0000',
        fill: { fillStyle: 'gradient', fillEnd: '#0000ff', junk: 1 },
      },
      {
        x: 0.9,
        y: 0.5,
        color: '#ff0000',
        fill: { fillStyle: 'pattern', fillPattern: 'stripes' },
      },
    ]).fills as { fill?: Record<string, unknown> }[];
    expect(plain.fill).toBeUndefined();
    expect(graded.fill).toEqual({ fillStyle: 'gradient', fillEnd: '#0000ff' });
    expect(dotted.fill).toMatchObject({ fillStyle: 'pattern' });
  });

  it('lays each across its own face, wherever the layer’s box is', () => {
    const { marks } = livePaintVector.draw(
      props([
        { x: 0.15, y: 0.5, color: '#ff0000', fill: { fillStyle: 'gradient' } },
        { x: 0.85, y: 0.5, color: '#00ff00' },
      ]),
      { width: 400, height: 400 },
    );
    const [plain, graded] = marks;
    expect(plain.fill).toEqual({ type: 'color', color: '#00ff00' });
    expect(graded.fill.type).toBe('linear');
    // Left of the middle of the box, and as wide as the face there is.
    expect(graded.mix?.dx).toBeLessThan(-20);
    const { x1, x2, y1, y2 } = graded.fill as Record<string, number> & {
      type: string;
    };
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeGreaterThan(40);
    expect(Math.hypot(x2 - x1, y2 - y1)).toBeLessThan(200);
  });
});
