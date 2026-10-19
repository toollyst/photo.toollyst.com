import { describe, expect, it } from 'vitest';

import type { PathData } from '../../src/core/vector-path';
import { getLayerSpec } from '../../src/layers';
import { layerSchema } from '../../src/layers/define';
import { hasLiveEffects, liveBoxOutline } from '../../src/layers/live-effects';
import { PathRecorder } from '../../src/layers/shape/to-path';
import type { VectorMark } from '../../src/layers/vector';
import { normalizeProps } from '../../src/schema';

/** A layer's props, every one filled in. */
function propsOf(kind: string, raw: Record<string, unknown>) {
  const spec = getLayerSpec(kind);
  if (!spec) throw new Error(`no ${kind}`);
  return normalizeProps(layerSchema(spec), raw) as Record<string, unknown>;
}

/** A layer's marks on a picture `image` big. */
function marksOf(
  kind: string,
  raw: Record<string, unknown>,
  image = { width: 200, height: 100 },
) {
  const spec = getLayerSpec(kind);
  if (!spec?.vector) throw new Error(`${kind} is not vectors`);
  return spec.vector.draw(propsOf(kind, raw), image).marks;
}

/** What a mark traces, as path data. */
function traced(mark: VectorMark): PathData {
  const recorder = new PathRecorder();
  mark.trace(recorder);
  return recorder.subpaths;
}

const BOX = {
  shape: 'rect',
  placement: { x: 0.25, y: 0.25, width: 0.5, height: 0.5, rotation: 0 },
  fill: '#ffffff',
};

describe('live effects on a shape', () => {
  it('draws as it did with none', () => {
    const [mark] = marksOf('shape', BOX);
    expect(traced(mark)[0].points).toHaveLength(4);
    expect(hasLiveEffects(propsOf('shape', BOX))).toBe(false);
  });

  it('draws the outline the effects make', () => {
    const raw = { ...BOX, effects: [{ type: 'round', radius: 5 }] };
    const [mark] = marksOf('shape', raw);
    expect(traced(mark)[0].points).toHaveLength(8);
    expect(hasLiveEffects(propsOf('shape', raw))).toBe(true);
  });

  it('draws the same at any size: a preview is the full size made small', () => {
    const raw = {
      ...BOX,
      effects: [{ type: 'roughen', size: 2, detail: 20, seed: 4 }],
    };
    const small = traced(marksOf('shape', raw)[0])[0].points;
    const big = traced(marksOf('shape', raw, { width: 800, height: 400 })[0])[0]
      .points;
    expect(big).toHaveLength(small.length);
    big.forEach((point, i) => {
      expect(point.x).toBeCloseTo(small[i].x * 4, 6);
      expect(point.y).toBeCloseTo(small[i].y * 4, 6);
    });
  });

  it('fills and outlines each copy on its own', () => {
    const marks = marksOf('shape', {
      ...BOX,
      strokeWidth: 1,
      effects: [{ type: 'transform', moveX: 10, copies: 2 }],
    });
    expect(marks).toHaveLength(3);
    expect(
      marks.every((mark) => mark.stroke && mark.fill.type === 'color'),
    ).toBe(true);
  });

  it('leaves out a hidden one', () => {
    const marks = marksOf('shape', {
      ...BOX,
      effects: [{ type: 'transform', moveX: 10, copies: 2, hidden: true }],
    });
    expect(marks).toHaveLength(1);
  });

  it('zig zags a line, an open outline still', () => {
    const [mark] = marksOf('shape', {
      ...BOX,
      shape: 'line',
      strokeWidth: 1,
      effects: [{ type: 'zigzag', ridges: 3, points: 'corner' }],
    });
    const [line] = traced(mark);
    expect(line.closed).toBe(false);
    expect(line.points).toHaveLength(5);
    expect(mark.stroke?.join).toBe('round');
  });
});

describe('an envelope on a path', () => {
  const LEAF = { placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 } };

  it('bends its outline by a warp style, and takes it off again', () => {
    const flat = traced(marksOf('path', LEAF)[0]);
    const bent = traced(
      marksOf('path', { ...LEAF, warp: 'arc', warpBend: 60 })[0],
    );
    expect(bent[0].points.length).toBeGreaterThan(flat[0].points.length);
    expect(hasLiveEffects(propsOf('path', { ...LEAF, warp: 'arc' }))).toBe(
      true,
    );
    expect(
      hasLiveEffects(propsOf('path', { ...LEAF, warp: 'arc', warpBend: 0 })),
    ).toBe(false);
  });

  it('bends by a mesh, after the effects', () => {
    const mesh = {
      columns: 2,
      rows: 2,
      points: [0, 0, 1, 0, 0, 1, 1.5, 1.5],
    };
    const props = propsOf('path', {
      ...LEAF,
      warp: 'mesh',
      warpMesh: mesh,
      effects: [{ type: 'transform', copies: 1, moveX: 10 }],
    });
    const pieces = liveBoxOutline(
      props,
      props.path as PathData,
      { width: 100, height: 100 },
      { width: 100, height: 100 },
    );
    expect(pieces).toHaveLength(2);
    // The leaf's bottom tip (0.5, 1) moves with the pulled corner.
    const tip = pieces?.[0][0].points.find(
      (point) => point.y > 1.05 && point.x > 0.6,
    );
    expect(tip).toBeDefined();
  });

  it('keeps a mesh that changes nothing as no envelope', () => {
    const props = propsOf('path', { ...LEAF, warp: 'mesh' });
    expect(hasLiveEffects(props)).toBe(false);
  });
});
