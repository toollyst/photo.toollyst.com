import type { Page } from '@playwright/test';

import { expect, solidPhoto, test } from '../../fixtures';
import {
  addLayer,
  call,
  colorsAt,
  near,
  openImage,
  photoOf,
  setValues,
  textOf,
  undo,
} from '../agent';

/*
 * What a photo's stack holds: layers, and the canvas and export settings
 * that are the Output's, not layers; paint and its eraser; and locked
 * layers. Ported from layer-stack.spec.ts, canvas-tools.spec.ts and
 * keyboard.spec.ts without their screens.
 */

const PHOTO: [number, number, number] = [40, 40, 200];
const RED = [255, 0, 0];

const stroke = (points: number[], erase = false) => ({
  points,
  size: 6,
  erase,
  color: '#ff0000',
  soft: null,
});

const open = async (page: Page) => {
  await page.goto('/');
  return openImage(page, solidPhoto('blue.png', 80, 60, PHOTO));
};

test('canvas and export settings are the Output’s, not layers', async ({
  page,
}) => {
  await open(page);
  const { stepId: crop } = await addLayer(page, 'layer:crop', {
    aspect: '1:1',
  });
  await addLayer(page, 'layer:encode', { quality: 75 });
  const read = await photoOf(page);
  // No layers for them: they are listed apart.
  expect(read.layers ?? []).toEqual([]);
  expect(read.canvas).toEqual([
    expect.objectContaining({ stepId: crop, toolId: 'layer:crop' }),
  ]);
  expect(read.export).toEqual([
    expect.objectContaining({ toolId: 'layer:encode' }),
  ]);
  // A layer added after them still goes between them: canvas, layers, export.
  await addLayer(page, 'layer:filter', { look: 'bw' });
  const after = await photoOf(page);
  expect(textOf(after.layers)).toContain('layer:filter');
  expect(after.canvas).toHaveLength(1);

  // Removing one takes it off the photo.
  await call(page, 'remove', { photoId: null, id: crop });
  expect((await photoOf(page)).canvas ?? []).toEqual([]);
});

test('paint lays strokes, and an erasing stroke takes them away', async ({
  page,
}) => {
  await open(page);
  const paint = (
    await addLayer(page, 'layer:paint', {
      strokes: [stroke([0.1, 0.5, 0.9, 0.5])],
    })
  ).stepId as string;
  expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], RED)).toBe(true);

  // A second stroke goes onto the same paint, and one undo takes it off.
  await setValues(page, paint, {
    strokes: [stroke([0.1, 0.5, 0.9, 0.5]), stroke([0.5, 0.1, 0.5, 0.9])],
  });
  expect(near((await colorsAt(page, [[0.5, 0.2]]))[0], RED)).toBe(true);
  await undo(page);
  expect(near((await colorsAt(page, [[0.5, 0.2]]))[0], PHOTO)).toBe(true);

  // Erasing is a stroke too.
  await setValues(page, paint, {
    strokes: [
      stroke([0.1, 0.5, 0.9, 0.5]),
      stroke([0.05, 0.5, 0.95, 0.5], true),
    ],
  });
  expect(near((await colorsAt(page, [[0.5, 0.5]]))[0], PHOTO)).toBe(true);
});

test('a layer locks and unlocks, and one undo takes the lock back', async ({
  page,
}) => {
  await open(page);
  const shape = (await addLayer(page, 'layer:shape')).stepId as string;
  const lock = (action: 'lock' | 'unlock') =>
    call(page, 'layer', {
      photoId: null,
      id: shape,
      action,
      name: null,
      with: null,
    });
  const locked = async () =>
    textOf(await photoOf(page, null, shape)).includes('"locked":true');
  await lock('lock');
  expect(await locked()).toBe(true);
  // (The canvas gives a locked layer no box, picking or nudging; an
  // agent's transform still moves it.)
  await lock('unlock');
  expect(await locked()).toBe(false);
  await undo(page);
  expect(await locked()).toBe(true);
});

test('duplicate, ungroup, group, move and remove, as the layer keys do', async ({
  page,
}) => {
  await open(page);
  type Row = { stepId?: string; groupId?: string; contains?: Row[] };
  /** The stack, bottom-up: a layer by how many it holds, else alone. */
  const shape = async () =>
    ((await photoOf(page)).layers as Row[]).map((row) =>
      row.contains ? `layer of ${row.contains.length}` : 'alone',
    );
  const act = (id: string, action: string) =>
    call(page, 'layer', {
      photoId: null,
      id,
      action,
      name: null,
      with: null,
    });
  const added = await addLayer(page, 'layer:text');
  const text = added.stepId as string;
  const layerId = added.layerId as string;
  // Copied on its layer.
  const copy = (await act(text, 'duplicate')).copyId as string;
  expect(await shape()).toEqual(['layer of 2']);
  // The layer taken apart: its things stay, standing alone.
  await act(layerId, 'ungroup');
  expect(await shape()).toEqual(['alone', 'alone']);
  // One put on a layer of its own again.
  await call(page, 'group_into_layer', {
    photoId: null,
    stepIds: [copy],
    name: 'Copy',
    layerId: null,
  });
  expect(await shape()).toEqual(['alone', 'layer of 1']);
  // The lone one moved up the stack.
  await call(page, 'move', { photoId: null, id: text, direction: 'up' });
  expect(await shape()).toEqual(['layer of 1', 'alone']);
  // Removed, and one undo brings it back.
  await call(page, 'remove', { photoId: null, id: text });
  expect(await shape()).toEqual(['layer of 1']);
  await undo(page);
  expect(await shape()).toEqual(['layer of 1', 'alone']);
});
