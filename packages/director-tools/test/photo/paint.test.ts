import type { Stroke } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const STROKE = {
  points: [0.1, 0.5, 0.9, 0.5],
  size: 4,
  color: '#ff0000',
  erase: null,
  pressure: null,
};

describe('painting with a brush', () => {
  test('paints new strokes with the brush, then more onto the same paint', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const made = await call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: { spacing: 10, flow: 30, texture: 'paper', blend: 'behind' },
      strokes: [{ ...STROKE, pressure: [0.2, 1] }],
    });
    const stepId = made.data.stepId as string;
    const paint = () =>
      documentOf(window)?.steps.find((step) => step.id === stepId);
    expect(paint()?.toolId).toBe('layer:paint');
    expect(paint()?.values.strokes).toEqual([
      {
        erase: false,
        size: 4,
        points: [0.1, 0.5, 0.9, 0.5],
        color: '#ff0000',
        pressure: [0.2, 1],
        brush: { spacing: 10, flow: 30, texture: 'paper', blend: 'behind' },
      },
    ]);
    await call('paint', {
      photoId: null,
      stepId,
      layerId: null,
      brush: null,
      strokes: [{ ...STROKE, erase: true }],
    });
    expect(paint()?.values.strokes).toHaveLength(2);
    await expect(
      call('paint', {
        photoId: null,
        stepId: 'nope',
        layerId: null,
        brush: null,
        strokes: [STROKE],
      }),
    ).rejects.toThrow('not a paint layer');
  });

  test('add_layer keeps a stroke’s brush too', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:paint',
      values: {
        strokes: [
          { ...STROKE, soft: null, erase: false, brush: { aliased: true } },
        ],
      },
      layerId: null,
    });
    const step = documentOf(window)?.steps.find(
      (each) => each.toolId === 'layer:paint',
    );
    expect(step?.values.strokes).toMatchObject([{ brush: { aliased: true } }]);
  });

  test('paints with one of the app’s brushes, across a symmetry, inside the selection', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window);
    const paint = (more: Record<string, unknown>) =>
      call('paint', {
        photoId: null,
        stepId: null,
        layerId: null,
        brush: { preset: 'pencil', opacity: 40 },
        strokes: [STROKE],
        ...more,
      });
    await expect(paint({ inside: true })).rejects.toThrow('select_area first');
    await call('select_area', {
      photoId: null,
      kind: 'rect',
      how: 'replace',
      xy: [0, 0, 0.5, 1],
    });
    const made = await paint({
      inside: true,
      symmetry: { kind: 'mandala', segments: 8 },
    });
    const now = documentOf(window);
    const step = now?.steps.find(({ id }) => id === made.data.stepId);
    if (!step) throw new Error('nothing was painted');
    const [stroke] = step.values.strokes as Stroke[];
    expect(stroke.brush?.tip).toBe('made:graphite');
    expect(stroke.brush?.opacity).toBe(40);
    // What it was made for is no stroke's.
    expect(stroke.brush?.madeSize).toBeUndefined();
    expect(stroke.symmetry).toMatchObject({
      kind: 'mandala',
      x: 0.5,
      segments: 8,
    });
    expect(stroke.within).toEqual(now?.area);
    await expect(paint({ brush: { preset: 'nope' } })).rejects.toThrow('nope');
  });
});

describe('vector strokes', () => {
  const across = Array.from({ length: 30 }, (_, i) => [
    0.1 + (0.8 * i) / 29,
    0.5,
  ]).flat();
  const down = Array.from({ length: 30 }, (_, i) => [
    0.5,
    0.1 + (0.8 * i) / 29,
  ]).flat();

  test('a pencil line, a blob joined with its color, an eraser cutting it', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const pencil = await call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: null,
      vector: 'pencil',
      strokes: [
        {
          points: across,
          size: 0.5,
          color: '#112233',
          erase: null,
          pressure: null,
        },
      ],
    });
    const line = (documentOf(window)?.steps ?? []).find(
      (step) => step.id === pencil.data.stepId,
    );
    expect(line).toMatchObject({
      toolId: 'layer:path',
      values: { stroke: '#112233', strokeWidth: 0.5 },
    });
    await call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: null,
      vector: 'blob',
      strokes: [
        {
          points: across,
          size: 4,
          color: '#ff0000',
          erase: null,
          pressure: null,
        },
        {
          points: down,
          size: 4,
          color: '#ff0000',
          erase: null,
          pressure: null,
        },
      ],
    });
    const blobs = (documentOf(window)?.steps ?? []).filter(
      (step) => step.toolId === 'layer:path' && step.values.fill === '#ff0000',
    );
    expect(blobs).toHaveLength(1);
    const erased = await call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: null,
      vector: 'erase',
      strokes: [
        { points: down, size: 6, color: null, erase: null, pressure: null },
      ],
    });
    expect(erased.data.stepIds).toHaveLength(1);
  });

  test('sprays copies of a layer as a symbol set, then sizes them', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const star = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { shape: 'star', fill: '#ffcc00' },
      layerId: null,
    });
    const stroke = {
      points: across,
      size: 10,
      color: null,
      erase: null,
      pressure: null,
    };
    const symbols = {
      of: star.data.stepId,
      density: 4,
      symbolSize: null,
      intensity: null,
      reverse: null,
      color: null,
    };
    const sprayed = await call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: null,
      symbols: { ...symbols, action: 'spray' },
      strokes: [stroke],
    });
    const setOf = () =>
      (documentOf(window)?.steps ?? []).find(
        (step) => step.id === sprayed.data.stepId,
      );
    expect(setOf()?.toolId).toBe('layer:symbols');
    const copies = setOf()?.values.instances as { size: number }[];
    expect(copies.length).toBeGreaterThan(5);
    await call('paint', {
      photoId: null,
      stepId: sprayed.data.stepId,
      layerId: null,
      brush: null,
      symbols: { ...symbols, action: 'size', intensity: 10 },
      strokes: [{ ...stroke, size: 40 }],
    });
    const sized = setOf()?.values.instances as { size: number }[];
    expect(sized[0].size).toBeGreaterThan(copies[0].size);
  });
});
