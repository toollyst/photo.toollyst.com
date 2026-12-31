import { describe, expect, it } from 'vitest';

import {
  recognizeShape,
  type ShaperShape,
} from '../../../src/core/path/shaper';
import type { PathXY } from '../../../src/core/path/vector-path';

/** Points along a closed ring of corners, `step` apart, a little shaky. */
function drawn(corners: PathXY[], step = 2, shake = 0.8): PathXY[] {
  const out: PathXY[] = [];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.max(1, Math.round(length / step));
    for (let k = 0; k < count; k++) {
      const t = k / count;
      const wobble = Math.sin(out.length * 1.7) * shake;
      out.push({
        x: a.x + (b.x - a.x) * t + wobble,
        y: a.y + (b.y - a.y) * t - wobble,
      });
    }
  });
  out.push({ ...out[0] });
  return out;
}

const turned = (p: PathXY, degrees: number, about: PathXY): PathXY => {
  const r = (degrees * Math.PI) / 180;
  const [x, y] = [p.x - about.x, p.y - about.y];
  return {
    x: about.x + x * Math.cos(r) - y * Math.sin(r),
    y: about.y + x * Math.sin(r) + y * Math.cos(r),
  };
};

const oval = (rx: number, ry: number, degrees = 0, count = 120) =>
  Array.from({ length: count + 1 }, (_, k) => {
    const a = (k / count) * Math.PI * 2;
    return turned(
      { x: 200 + rx * Math.cos(a), y: 200 + ry * Math.sin(a) },
      degrees,
      { x: 200, y: 200 },
    );
  });

const boxed = (shape: ShaperShape | null) => {
  if (!shape || !('cx' in shape)) throw new Error(`not boxed: ${shape?.kind}`);
  return shape;
};

describe('the Shaper tool', () => {
  it('draws a rough rectangle true, level when nearly level', () => {
    const shape = boxed(
      recognizeShape(
        drawn([
          { x: 10, y: 20 },
          { x: 110, y: 22 },
          { x: 110, y: 82 },
          { x: 10, y: 80 },
        ]),
      ),
    );
    expect(shape.kind).toBe('rect');
    expect(shape.rotation).toBe(0);
    expect(shape.width).toBeCloseTo(100, -1);
    expect(shape.height).toBeCloseTo(60, -1);
    expect(shape.cx).toBeCloseTo(60, -1);
    expect(shape.cy).toBeCloseTo(51, -1);
  });

  it('keeps a rectangle drawn turned, turned', () => {
    const about = { x: 100, y: 100 };
    const corners = [
      { x: 50, y: 70 },
      { x: 150, y: 70 },
      { x: 150, y: 130 },
      { x: 50, y: 130 },
    ].map((p) => turned(p, 30, about));
    const shape = boxed(recognizeShape(drawn(corners)));
    expect(shape.kind).toBe('rect');
    expect(shape.rotation).toBeCloseTo(30, -1);
    expect(shape.width).toBeCloseTo(100, -1);
    expect(shape.height).toBeCloseTo(60, -1);
  });

  it('makes a nearly round drawing a circle, and an oval an ellipse', () => {
    const circle = boxed(recognizeShape(oval(50, 48)));
    expect(circle.kind).toBe('ellipse');
    expect(circle.width).toBe(circle.height);
    expect(circle.rotation).toBe(0);
    const ellipse = boxed(recognizeShape(oval(100, 50, 20)));
    expect(ellipse.kind).toBe('ellipse');
    expect(ellipse.rotation).toBeCloseTo(20, -1);
    expect(ellipse.width).toBeCloseTo(200, -1);
    expect(ellipse.height).toBeCloseTo(100, -1);
  });

  it('finds a triangle’s three corners', () => {
    const shape = recognizeShape(
      drawn([
        { x: 0, y: 100 },
        { x: 50, y: 0 },
        { x: 120, y: 100 },
      ]),
    );
    if (shape?.kind !== 'triangle')
      throw new Error(`not a triangle: ${shape?.kind}`);
    const sorted = [...shape.points].sort((a, b) => a.x - b.x);
    expect(sorted[0].x).toBeCloseTo(0, -1);
    expect(sorted[1].y).toBeCloseTo(0, -1);
    expect(sorted[2].x).toBeCloseTo(120, -1);
  });

  it('makes a rough hexagon a regular polygon', () => {
    const hexagon = Array.from({ length: 6 }, (_, k) => {
      const a = -Math.PI / 2 + (k * Math.PI * 2) / 6;
      return { x: 200 + 80 * Math.cos(a), y: 200 + 80 * Math.sin(a) };
    });
    const shape = boxed(recognizeShape(drawn(hexagon, 2, 0.5)));
    expect(shape.kind).toBe('polygon');
    expect(shape.sides).toBe(6);
    expect(shape.width).toBeCloseTo(160, -1);
    expect(shape.rotation).toBe(0);
  });

  it('straightens a line, level when nearly level; an open curve is nothing', () => {
    const shaky = Array.from({ length: 50 }, (_, k) => ({
      x: k * 4,
      y: 100 + k * 0.1 + Math.sin(k) * 0.5,
    }));
    const line = recognizeShape(shaky);
    if (line?.kind !== 'line') throw new Error('not a line');
    expect(line.from.y).toBeCloseTo(line.to.y, 5);
    const arc = Array.from({ length: 40 }, (_, k) => {
      const a = (k / 40) * Math.PI;
      return { x: 100 + 50 * Math.cos(a), y: 100 + 50 * Math.sin(a) };
    });
    expect(recognizeShape(arc)).toBeNull();
  });
});
