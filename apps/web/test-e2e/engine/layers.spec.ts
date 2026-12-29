import type { Page } from '@playwright/test';

import { expect, solidPhoto, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  openImage,
  photoOf,
  setValues,
  start,
  textOf,
  undo,
} from './agent';

/*
 * Layers as in Photoshop: elements added by hand (text, shapes, fills,
 * images, adjustments) and layers (boards) that hold them and blend as
 * one. Ported from manual-layers.spec.ts and boards.spec.ts, without their
 * screens.
 */

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

type Row = {
  groupId?: string;
  stepId?: string;
  kind?: string;
  name?: string;
  toolId?: string;
  summary?: string;
  hidden?: boolean;
  values?: Record<string, unknown>;
  contains?: Row[];
};

const layersOf = async (page: Page, photoId: string | null = null) =>
  (await photoOf(page, photoId)).layers as Row[];

const valuesOf = async (page: Page, id: string) =>
  (await photoOf(page, null, id)).values as Record<string, unknown>;

/** A photo of one orange, 320 × 200. */
async function orange(page: Page) {
  await start(page);
  return openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
}

test('a text layer starts placed by hand, on a layer of its own', async ({
  page,
}) => {
  await orange(page);
  const { stepId, layerId } = await addLayer(page, 'layer:text', {
    position: 'free',
  });
  expect(await layersOf(page)).toEqual([
    expect.objectContaining({
      groupId: layerId,
      kind: 'layer',
      contains: [expect.objectContaining({ stepId, summary: '“Your text”' })],
    }),
  ]);
  expect(await valuesOf(page, stepId as string)).toMatchObject({
    text: 'Your text',
    position: 'free',
    placement: expect.objectContaining({ width: expect.any(Number) }),
    blend: 'source-over',
  });
});

test('a color fill covers the photo, and its opacity and its layer’s blend mix it in', async ({
  page,
}) => {
  await orange(page);
  const { stepId, layerId } = await addLayer(page, 'layer:fill');
  expect(textOf(await layersOf(page))).toContain('#1d4ed8');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([FILL]);

  await setValues(page, stepId as string, { opacity: 50 });
  expect(textOf(await layersOf(page))).toContain('opacity 50%');
  const [half] = await colorsAt(page, [[0.5, 0.5]]);
  half.forEach((value, i) => {
    expect(value).toBeGreaterThan(Math.min(PHOTO[i], FILL[i]) - 2);
    expect(value).toBeLessThan(Math.max(PHOTO[i], FILL[i]) + 2);
    // Mixed on its layer, then the layer onto the photo: a level of rounding.
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(5);
  });

  // The layer's own blend mixes the layer onto the photo. Multiply darkens:
  // never lighter than either color.
  await setValues(page, stepId as string, { opacity: 100 });
  await setValues(page, layerId as string, { blend: 'multiply' });
  const [multiplied] = await colorsAt(page, [[0.5, 0.5]]);
  multiplied.forEach((value, i) => {
    expect(
      Math.abs(value - Math.round((PHOTO[i] * FILL[i]) / 255)),
    ).toBeLessThan(3);
  });
});

test('a rectangle is drawn where its box is', async ({ page }) => {
  await orange(page);
  const { stepId } = await addLayer(page, 'layer:shape', { shape: 'rect' });
  // White, in a box from 30% to 70% on each side.
  expect(
    await colorsAt(page, [
      [0.35, 0.35],
      [0.2, 0.2],
    ]),
  ).toEqual([[255, 255, 255], PHOTO]);
  await setValues(page, stepId as string, {
    placement: box(0.1, 0.1, 0.4, 0.4),
  });
  expect(
    await colorsAt(page, [
      [0.12, 0.12],
      [0.48, 0.48],
      [0.6, 0.6],
    ]),
  ).toEqual([[255, 255, 255], [255, 255, 255], PHOTO]);
});

test('an adjustment layer says what it changes', async ({ page }) => {
  await orange(page);
  const { stepId } = await addLayer(page, 'layer:tone');
  expect(textOf(await layersOf(page))).toContain('No change');
  await setValues(page, stepId as string, { shadows: 40 });
  expect(textOf(await layersOf(page))).toContain('shadows +40');
});

test('an image layer places another open photo, and one undo removes it', async ({
  page,
}) => {
  const BLUE: [number, number, number] = [20, 90, 220];
  await start(page);
  await openImage(page, solidPhoto('logo.png', 40, 40, BLUE));
  const main = await openImage(page, solidPhoto('photo.png', 320, 200, PHOTO));
  await addLayer(page, 'layer:image', null, null, main);
  expect(textOf(await layersOf(page, main))).toContain('layer:image');
  // A square logo, whole, in the middle of its box.
  expect(
    await colorsAt(
      page,
      [
        [0.5, 0.5],
        [0.05, 0.05],
      ],
      main,
    ),
  ).toEqual([BLUE, PHOTO]);

  await undo(page, main);
  expect(await layersOf(page, main)).toEqual([]);
});

test('a layer holds what is added onto it; it is renamed, and undo takes back one thing at a time', async ({
  page,
}) => {
  await orange(page);
  const { layerId } = await addLayer(page, 'layer:board');
  expect(await layersOf(page)).toEqual([
    expect.objectContaining({
      groupId: layerId,
      name: 'Layer 1',
      contains: [],
    }),
  ]);
  await addLayer(page, 'layer:text', { position: 'free' }, layerId as string);
  await addLayer(page, 'layer:shape', { shape: 'ellipse' }, layerId as string);
  // On the layer, bottom up: the text, then the ellipse.
  const [layer] = await layersOf(page);
  expect(layer.contains?.map((row) => row.toolId)).toEqual([
    'layer:text',
    'layer:shape',
  ]);

  await call(page, 'layer', {
    photoId: null,
    id: layerId,
    action: 'rename',
    name: 'Badge',
    with: null,
  });
  expect((await layersOf(page))[0].name).toBe('Badge');

  await undo(page);
  expect((await layersOf(page))[0]).toMatchObject({ name: 'Layer 1' });
  await undo(page);
  expect((await layersOf(page))[0].contains).toHaveLength(1);
});

test('elements added with no layer named get one each; one moves past the next, or to a place', async ({
  page,
}) => {
  await orange(page);
  const fill = await addLayer(page, 'layer:fill');
  const text = await addLayer(page, 'layer:text', { position: 'free' });
  expect(fill.layerId).not.toBe(text.layerId);
  expect(await layersOf(page)).toEqual([
    expect.objectContaining({
      groupId: fill.layerId,
      contains: [expect.objectContaining({ toolId: 'layer:fill' })],
    }),
    expect.objectContaining({
      groupId: text.layerId,
      contains: [expect.objectContaining({ toolId: 'layer:text' })],
    }),
  ]);

  // Moved up, the fill goes past the text, its layer with it: one press, one place.
  const move = (direction: string, of: unknown = null) =>
    call(page, 'move', { photoId: null, id: fill.stepId, direction, of });
  await move('up');
  expect((await layersOf(page)).map(({ groupId }) => groupId)).toEqual([
    text.layerId,
    fill.layerId,
  ]);
  // And to where it is sent: in the other's layer, over what is there.
  await move('in', text.layerId);
  const [only, ...others] = await layersOf(page);
  expect(others).toEqual([]);
  expect(only.groupId).toBe(text.layerId);
  expect(only.contains).toMatchObject([
    { toolId: 'layer:text' },
    { groupId: fill.layerId },
  ]);
  await move('under', text.layerId);
  expect((await layersOf(page)).map(({ groupId }) => groupId)).toEqual([
    fill.layerId,
    text.layerId,
  ]);
});

test('a layer blends all it holds at its opacity, and hides as one', async ({
  page,
}) => {
  await orange(page);
  const { stepId, layerId } = await addLayer(page, 'layer:fill');
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([FILL]);

  await setValues(page, layerId as string, { opacity: 50 });
  const [half] = await colorsAt(page, [[0.5, 0.5]]);
  half.forEach((value, i) => {
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(3);
  });

  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: true });
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([PHOTO]);
  await call(page, 'set_hidden', { photoId: null, id: layerId, hidden: false });

  // A color changed, then undone: the color as it was.
  await setValues(page, layerId as string, { opacity: 100 });
  await setValues(page, stepId as string, { color: '#00ff00' });
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([[0, 255, 0]]);
  await undo(page);
  expect(await valuesOf(page, stepId as string)).toMatchObject({
    color: '#1d4ed8',
  });
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([FILL]);
});

test('an effect on a layer changes only what is on it', async ({ page }) => {
  await orange(page);
  const { layerId } = await addLayer(page, 'layer:board');
  const onLayer = await addLayer(page, 'layer:adjust', null, layerId as string);
  expect((await layersOf(page))[0].contains).toHaveLength(1);
  await setValues(page, onLayer.stepId as string, { brightness: -100 });
  // Nothing is on the layer, so the photo under it stays as it was.
  expect(await colorsAt(page, [[0.5, 0.5]])).toEqual([PHOTO]);

  // The same adjustment on its own changes everything under it.
  const alone = await addLayer(page, 'layer:adjust');
  await setValues(page, alone.stepId as string, { brightness: -100 });
  const [darker] = await colorsAt(page, [[0.5, 0.5]]);
  expect(darker[0]).toBeLessThan(PHOTO[0] - 40);
});
