import { writeAse } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const stepOf = (window: MemoryWindow, id: unknown, photoId = 'beach.jpg') =>
  (window.drafts.get(photoId) ?? window.committed.get(photoId))?.steps.find(
    (step) => step.id === id,
  );

const NONE = { at: null, style: null, text: null };

describe('text_style', () => {
  test('styles a word, paragraphs and edits the text by its words', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'SALE 50% off\nToday only', position: 'free' },
      layerId: null,
    });
    const { stepId } = added.data;
    const styled = await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'characters',
      at: { find: '50%' },
      style: { scale: 200, color: '#ff0000', font: 'Inter' },
    });
    expect(styled.data).toMatchObject({ changed: true });
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
    ]);

    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'paragraphs',
      at: { paragraphs: [1] },
      style: { align: 'right', spaceBefore: 40, color: '#00ff00' },
    });
    // A color is no paragraph setting: only align and space.
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);

    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'edit',
      at: { find: '50', occurrence: 0 },
      text: '70',
    });
    const step = stepOf(window, stepId);
    expect(step?.values.text).toBe('SALE 70% off\nToday only');
    expect(step?.values.runs).toEqual([
      { start: 5, end: 8, scale: 200, color: '#ff0000', font: 'g:Inter' },
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);

    // Settings back to the layer's.
    await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'characters',
      style: { clear: ['scale', 'color', 'font'] },
    });
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      { start: 13, end: 23, align: 'right', spaceBefore: 40 },
    ]);
  });

  test('says when the words are not in the text', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Hello' },
      layerId: null,
    });
    const missing = call('text_style', {
      ...NONE,
      photoId: null,
      stepId: added.data.stepId,
      action: 'characters',
      at: { find: 'bye' },
      style: { underline: true },
    });
    await expect(missing).rejects.toThrow('"bye" is not in the text.');
  });

  test('touch moves, scales and turns one letter (Touch Type)', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const added = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale' },
      layerId: null,
    });
    const { stepId } = added.data;
    const touched = await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'touch',
      touch: { letter: 0, move: [10, 20], scale: 150, rotate: 15 },
    });
    expect(touched.data).toMatchObject({ changed: true, did: 'Touch Type' });
    expect(stepOf(window, stepId)?.values.runs).toEqual([
      {
        start: 0,
        end: 1,
        nudge: 10,
        baselineShift: 20,
        scale: 150,
        rotation: 15,
      },
    ]);
    const past = await call('text_style', {
      ...NONE,
      photoId: null,
      stepId,
      action: 'touch',
      touch: { letter: 9, rotate: 15 },
    });
    expect(past.data).toMatchObject({ changed: false });
  });
});

describe('swatches', () => {
  test('a global swatch and a character style, changed, reach what follows them', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const shape = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: null,
      layerId: null,
    });
    const text = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Big sale' },
      layerId: null,
    });
    const BLANK = {
      photoId: null,
      id: null,
      name: null,
      swatch: null,
      style: null,
      to: null,
    };
    const swatch = await call('swatches', {
      ...BLANK,
      kind: 'swatch',
      action: 'set',
      name: 'Brand',
      swatch: { color: '#ff0000', global: true },
    });
    const swatchId = swatch.data.id;
    expect(swatchId).toEqual(expect.any(String));
    await call('swatches', {
      ...BLANK,
      kind: 'swatch',
      action: 'apply',
      id: swatchId,
      to: { layers: [shape.data.stepId] },
    });
    const style = await call('swatches', {
      ...BLANK,
      kind: 'character',
      action: 'set',
      name: 'Accent',
      style: { weight: 700, font: 'Inter' },
    });
    await call('swatches', {
      ...BLANK,
      kind: 'character',
      action: 'apply',
      id: style.data.id,
      to: { stepId: text.data.stepId, find: 'sale' },
    });
    await call('swatches', {
      ...BLANK,
      kind: 'swatch',
      action: 'set',
      id: swatchId,
      swatch: { color: '#0000ff' },
    });
    await call('swatches', {
      ...BLANK,
      kind: 'character',
      action: 'set',
      id: style.data.id,
      style: { weight: 900, font: 'Inter' },
    });
    expect(stepOf(window, shape.data.stepId)?.values.fill).toBe('#0000ff');
    expect(stepOf(window, text.data.stepId)?.values.runs).toEqual([
      {
        start: 4,
        end: 8,
        weight: 900,
        font: 'g:Inter',
        characterStyle: style.data.id,
      },
    ]);
    const photo = await call('get_photo', {
      photoId: null,
      detail: null,
    });
    expect(photo.data.library.swatches).toEqual([
      { id: swatchId, name: 'Brand', color: '#0000ff', global: true },
    ]);
  });

  test('a swatch file’s swatches come in', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: null,
      layerId: null,
    });
    const file = writeAse([
      { name: 'Ink', color: '#112233', global: true },
      { name: 'Paper', color: '#fafafa', global: false },
    ]);
    const made = await call('swatches', {
      photoId: null,
      kind: 'swatch',
      action: 'set',
      id: null,
      name: null,
      swatch: { file: btoa(String.fromCharCode(...file)) },
      style: null,
      to: null,
    });
    expect(made.data.ids).toHaveLength(2);
    const photo = await call('get_photo', { photoId: null, detail: null });
    expect(
      photo.data.library.swatches.map((s: { name: string }) => s.name),
    ).toEqual(['Ink', 'Paper']);
  });
});

describe('graphic styles', () => {
  test('a look kept from a shape, put on text, redefined and followed', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const BLANK = {
      photoId: null,
      id: null,
      name: null,
      swatch: null,
      style: null,
      to: null,
    };
    const shape = await call('add_layer', {
      photoId: null,
      toolId: 'layer:shape',
      values: { fill: '#ff0000', stroke: '#222222', strokeWidth: 4 },
      layerId: null,
    });
    const text = await call('add_layer', {
      photoId: null,
      toolId: 'layer:text',
      values: { text: 'Sale' },
      layerId: null,
    });
    const kept = await call('swatches', {
      ...BLANK,
      kind: 'graphic',
      action: 'set',
      name: 'Alert',
      to: { layers: [shape.data.stepId] },
    });
    const id = kept.data.id;
    await call('swatches', {
      ...BLANK,
      kind: 'graphic',
      action: 'apply',
      id,
      to: { layers: [text.data.stepId] },
    });
    expect(stepOf(window, text.data.stepId)).toMatchObject({
      graphicStyle: id,
      values: { color: '#ff0000' },
    });
    // The shape turns yellow and the style is redefined from it.
    await call('set_values', {
      photoId: null,
      stepId: shape.data.stepId,
      values: { fill: '#ffff00' },
      props: null,
    });
    await call('swatches', {
      ...BLANK,
      kind: 'graphic',
      action: 'set',
      id,
      to: { layers: [shape.data.stepId] },
    });
    expect(stepOf(window, text.data.stepId)?.values.color).toBe('#ffff00');
    await call('swatches', {
      ...BLANK,
      kind: 'graphic',
      action: 'unlink',
      to: { layers: [text.data.stepId] },
    });
    expect(stepOf(window, text.data.stepId)?.graphicStyle).toBeUndefined();
  });
});

test('a harmony rule adds a color group of five, as the Color Guide does', async () => {
  const { call } = await connectAgent(createMemoryWindow(), 'auto');
  const made = await call('swatches', {
    photoId: null,
    id: null,
    name: 'Brand',
    kind: 'swatch',
    action: 'set',
    swatch: { color: '#ff0000', harmony: 'split-complementary' },
    style: null,
    to: null,
  });
  expect(made.data.ids).toHaveLength(5);
  const photo = await call('get_photo', { photoId: null, detail: null });
  const swatches = (
    photo.data as { library: { swatches: { group: string }[] } }
  ).library.swatches;
  expect(swatches.map((swatch) => swatch.group)).toEqual(
    Array(5).fill('Brand'),
  );
});

test('a brush defined from a layer is kept by name and painted with', async () => {
  const window = createMemoryWindow();
  const { call } = await connectAgent(window, 'auto');
  const dot = await call('add_layer', {
    photoId: null,
    toolId: 'layer:shape',
    values: {
      shape: 'ellipse',
      fill: '#000000',
      placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.1, rotation: 0 },
    },
    layerId: null,
  });
  const BLANK = {
    photoId: null,
    id: null,
    swatch: null,
    style: null,
  };
  const made = await call('swatches', {
    ...BLANK,
    kind: 'brush',
    action: 'set',
    name: 'Leaf',
    brush: { spacing: 60, flipXJitter: true },
    to: { layers: [dot.data.stepId] },
  });
  const id = made.data.id as string;
  const photo = await call('get_photo', { photoId: null, detail: null });
  const [kept] = (
    photo.data as {
      library: { brushes: { name: string; style: Record<string, unknown> }[] };
    }
  ).library.brushes;
  // The tip by its size only, wider than tall as the dot is.
  expect(kept).toMatchObject({
    name: 'Leaf',
    style: {
      spacing: 60,
      flipXJitter: true,
      tip: expect.stringMatching(/^\d+x\d+$/),
    },
  });
  const [w, h] = String(kept.style.tip).split('x').map(Number);
  expect(w).toBeGreaterThan(h);

  const painted = await call('paint', {
    photoId: null,
    stepId: null,
    layerId: null,
    brush: { preset: 'Leaf', spacing: 30 },
    strokes: [
      {
        points: [0.1, 0.1, 0.9, 0.9],
        size: 5,
        color: '#00aa00',
        erase: null,
        pressure: null,
      },
    ],
  });
  const step = (
    window.drafts.get('beach.jpg') ?? window.committed.get('beach.jpg')
  )?.steps.find((each) => each.id === painted.data.stepId);
  const [stroke] = (step?.values.strokes ?? []) as {
    brush: Record<string, unknown>;
  }[];
  expect(stroke.brush).toMatchObject({ spacing: 30, flipXJitter: true });
  expect(String(stroke.brush.tip)).toMatch(/^\d+x\d+:/);

  // Renamed and changed by id; deleted.
  await call('swatches', {
    ...BLANK,
    kind: 'brush',
    action: 'set',
    id,
    name: 'Fern',
    brush: { dual: true },
    to: null,
  });
  const again = await call('get_photo', { photoId: null, detail: null });
  expect(
    (
      again.data as {
        library: {
          brushes: {
            name: string;
            style: { dual?: boolean; spacing?: number };
          }[];
        };
      }
    ).library.brushes[0],
  ).toMatchObject({ name: 'Fern', style: { dual: true, spacing: 60 } });
  await call('swatches', {
    ...BLANK,
    kind: 'brush',
    action: 'remove',
    id,
    name: null,
    to: null,
  });
  await expect(
    call('paint', {
      photoId: null,
      stepId: null,
      layerId: null,
      brush: { preset: 'Fern' },
      strokes: [
        {
          points: [0.1, 0.1],
          size: 5,
          color: null,
          erase: null,
          pressure: null,
        },
      ],
    }),
  ).rejects.toThrow('keeps no brush Fern');
});
