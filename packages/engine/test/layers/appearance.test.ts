import { describe, expect, it } from 'vitest';

import { getLayerSpec } from '../../src/layers';
import { appearancePaints } from '../../src/layers/appearance';
import { layerSchema } from '../../src/layers/define';
import { markRuns } from '../../src/layers/vector';
import { normalizeProps } from '../../src/schema';

const IMAGE = { width: 200, height: 100 };

/** A layer's marks, its props filled in. */
function marksOf(kind: string, raw: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) throw new Error(`${kind} is not vectors`);
  const props = normalizeProps(layerSchema(spec), raw);
  return spec.vector.draw(props, IMAGE).marks;
}

const BOX = {
  shape: 'rect',
  placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  fill: '#ffffff',
};

describe('an appearance on a shape', () => {
  it('draws nothing more without one', () => {
    expect(marksOf('shape', BOX)).toHaveLength(1);
  });

  it('draws its entries under and over the shape’s own fill', () => {
    const marks = marksOf('shape', {
      ...BOX,
      appearance: [
        { type: 'stroke', color: '#ff0000', width: 4, opacity: 50 },
        { type: 'fill', color: '#0000ff', behind: true, x: 2, y: 1 },
      ],
    });
    expect(marks).toHaveLength(3);
    const [under, own, over] = marks;
    expect(under.fill).toEqual({ type: 'color', color: '#0000ff' });
    // 2% and 1% of the shorter side (100 px), along the box's axes.
    expect(under.mix).toMatchObject({ opacity: 1, dx: 2, dy: 1 });
    expect(own.fill).toEqual({ type: 'color', color: '#ffffff' });
    expect(own.mix).toBeUndefined();
    expect(over.stroke).toMatchObject({ color: '#ff0000', width: 4 });
    expect(over.mix).toMatchObject({ opacity: 0.5, blend: 'source-over' });
  });

  it('paints an outline with a gradient across the box', () => {
    const [mark] = marksOf('shape', {
      ...BOX,
      fill: 'transparent',
      appearance: [
        {
          type: 'stroke',
          paint: 'linear',
          angle: 0,
          color: '#ff0000',
          end: '#0000ff',
          width: 2,
          align: 'inside',
          dash: 'custom',
          dashes: [3, 1],
          cap: 'butt',
          join: 'bevel',
        },
      ],
    }).slice(-1);
    expect(mark.stroke).toMatchObject({
      width: 2,
      align: 'inside',
      dashes: [3, 1],
      join: 'bevel',
      gradient: { type: 'linear', x1: -50, x2: 50 },
    });
    expect(mark.stroke?.cap).toBeUndefined();
  });

  it('keeps one entry’s marks together, a width that changes as its outline', () => {
    const marks = marksOf('shape', {
      ...BOX,
      appearance: [
        {
          type: 'stroke',
          width: 3,
          profile: 'lens',
          blend: 'multiply',
        },
      ],
    });
    const over = marks.slice(1);
    // The outline is a filled mark; the mark it is drawn along too.
    expect(over.some((mark) => mark.outline)).toBe(true);
    const runs = markRuns(marks);
    expect(runs).toHaveLength(2);
    expect(runs[1].mix?.blend).toBe('multiply');
    expect(runs[1].marks).toEqual(over);
  });

  it('leaves fills off a line, and an empty or hidden entry out', () => {
    const marks = marksOf('shape', {
      shape: 'line',
      strokeWidth: 1,
      appearance: [
        { type: 'fill', color: '#ff0000' },
        { type: 'stroke', width: 0 },
        { type: 'stroke', hidden: true },
        { type: 'stroke', color: 'transparent' },
        { type: 'stroke', width: 2 },
      ],
    });
    expect(marks).toHaveLength(2);
    expect(marks[1].stroke?.width).toBe(2);
  });
});

describe('an appearance on a path', () => {
  it('fills only a closed one, by its rule', () => {
    const marks = marksOf('path', {
      fillRule: 'nonzero',
      appearance: [{ type: 'fill', color: '#00ff00' }],
    });
    expect(marks[1]).toMatchObject({
      fill: { type: 'color', color: '#00ff00' },
      fillRule: 'nonzero',
    });
    const open = marksOf('path', {
      path: [
        {
          closed: false,
          points: [
            { x: 0, y: 0, in: null, out: null },
            { x: 1, y: 1, in: null, out: null },
          ],
        },
      ],
      strokeWidth: 1,
      appearance: [{ type: 'fill', color: '#00ff00' }],
    });
    expect(open).toHaveLength(1);
  });
});

describe('an appearance on text, as the canvas paints it', () => {
  it('strokes over the edge in font sizes, one width all along', () => {
    const { under, over } = appearancePaints(
      [
        { type: 'stroke', width: 10, align: 'outside', profile: 'lens' },
        { type: 'fill', paint: 'radial', behind: true },
      ],
      0.5,
      { width: 40, height: 20, cx: 10, cy: 0 },
    );
    expect(over[0].stroke).toMatchObject({ width: 5 });
    expect(over[0].stroke?.align).toBeUndefined();
    expect(under[0].fill).toMatchObject({ type: 'radial', cx: 10, rx: 20 });
  });
});
