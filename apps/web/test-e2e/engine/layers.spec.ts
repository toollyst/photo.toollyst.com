import type { Page } from '@playwright/test';

import { expect, photo, solidPhoto, test } from '../fixtures';
import {
  addLayer,
  addTool,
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
 * images, adjustments), layers (boards) that hold them and blend as one,
 * ready-made layers, and the text layers effect tools bring along. Ported
 * from manual-layers.spec.ts, boards.spec.ts and companions.spec.ts,
 * without their screens.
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
    strength: null,
    with: null,
  });
  expect((await layersOf(page))[0].name).toBe('Badge');

  await undo(page);
  expect((await layersOf(page))[0]).toMatchObject({ name: 'Layer 1' });
  await undo(page);
  expect((await layersOf(page))[0].contains).toHaveLength(1);
});

test('elements added with no layer named get one each; a thing moves onto the next layer', async ({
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

  // Moved up, the fill joins the text's layer; its own is left empty.
  await call(page, 'move', {
    photoId: null,
    id: fill.stepId,
    direction: 'up',
  });
  const [below, above] = await layersOf(page);
  expect(below).toMatchObject({ groupId: fill.layerId, contains: [] });
  expect(above.groupId).toBe(text.layerId);
  expect(above.contains?.map((row) => row.toolId).sort()).toEqual([
    'layer:fill',
    'layer:text',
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

test('ready-made layers go on as one layer, each thing on it its own', async ({
  page,
}) => {
  // Adds them one by one, so it grows with the list.
  test.setTimeout(60_000);
  await orange(page);
  const { readyMade } = (await call(page, 'list_tools', {
    category: null,
  })) as { readyMade: { presetId: string; name: string }[] };
  expect(readyMade.length).toBeGreaterThanOrEqual(10);
  for (const { presetId, name } of readyMade) {
    const { layerId, added } = await call(page, 'add_ready_made', {
      photoId: null,
      presetId,
    });
    // The layer, and at least one thing on it.
    expect(added, presetId).toEqual([
      expect.objectContaining({ groupId: layerId, kind: 'layer', name }),
      expect.anything(),
      ...(added as unknown[]).slice(2).map(() => expect.anything()),
    ]);
    expect((await undo(page)).changed, presetId).toBe(true);
  }
  expect(await layersOf(page)).toEqual([]);

  // A sale badge: a circle and its text, on a layer of their own.
  await call(page, 'add_ready_made', { photoId: null, presetId: 'sale-badge' });
  const [badge] = await layersOf(page);
  expect(badge).toMatchObject({ name: 'Sale badge', kind: 'layer' });
  expect(badge.contains).toEqual([
    expect.objectContaining({ toolId: 'layer:shape', summary: 'Ellipse' }),
    expect.objectContaining({
      toolId: 'layer:text',
      summary: expect.stringMatching(/^“SALE/),
    }),
  ]);
});

/** The date stamp effect tools start with, as `todayStamp()` writes it. */
function todayStamp() {
  const now = new Date();
  return `'${String(now.getFullYear()).slice(2)} ${now.getMonth() + 1} ${now.getDate()}`;
}

test('an effect tool brings its date as a text layer of its own', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('party.png', 400, 300));
  const { stepId } = await addTool(page, 'disposable-camera');
  // One group, with the effect and the date in it.
  const [group] = await layersOf(page);
  expect(group).toMatchObject({
    kind: 'tool with its own layers',
    contains: expect.arrayContaining([
      expect.objectContaining({
        stepId,
        summary: expect.stringContaining('grain 45%'),
      }),
      expect.objectContaining({
        toolId: 'layer:text',
        summary: `“${todayStamp()}”`,
      }),
    ]),
  });
  // The effect's values are only the effect's.
  expect(await valuesOf(page, stepId as string)).not.toHaveProperty('text');
  const date = group.contains?.find((row) => row.toolId === 'layer:text');
  if (!date?.stepId) throw new Error('no date');
  // Bottom right, as the camera prints it.
  expect(await valuesOf(page, date.stepId)).toMatchObject({
    text: todayStamp(),
    position: 'bottom-right',
  });

  // Color and place are the layer's own settings: green ink, top left.
  await setValues(page, date.stepId, {
    color: '#00ff66',
    position: 'top-left',
  });
  const corner: [number, number][] = [];
  for (let x = 0.01; x < 0.4; x += 0.01) {
    for (let y = 0.01; y < 0.2; y += 0.02) corner.push([x, y]);
  }
  const ink = await colorsAt(page, corner);
  expect(ink.some(([r, g]) => g > 150 && r < 120)).toBe(true);
});

test('one undo takes a tool and its text layer off together', async ({
  page,
}) => {
  await start(page);
  await openImage(page, photo('tape.png', 400, 300));
  await addTool(page, 'vhs-effect');
  expect(textOf(await layersOf(page))).toContain('PLAY ▶');
  await undo(page);
  expect(await layersOf(page)).toEqual([]);
});
