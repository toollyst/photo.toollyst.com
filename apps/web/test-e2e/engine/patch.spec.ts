import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures';
import { addLayer, box, call, colorsAt, near, newCanvas, start } from './agent';

/*
 * Photoshop's Patch tool and Content-Aware Move as an agent uses them: a
 * patch layer whose mask is the area, the picture under it unchanged.
 */

const RED = [255, 0, 0];
const WHITE = [255, 255, 255];

const retouch = (page: Page, args: Record<string, unknown>) =>
  call(page, 'retouch', {
    photoId: null,
    strokes: null,
    box: null,
    by: null,
    stepId: null,
    ...args,
  });

/** A white canvas with a red square at the left. */
async function redSquare(page: Page) {
  await start(page);
  await newCanvas(page, 400, 200, '#ffffff');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.1, 0.4, 0.1, 0.2),
  });
}

/** Around the square, with white to meet. */
const AROUND = [0.05, 0.3, 0.2, 0.4];

test('move takes the square to the right and fills where it was', async ({
  page,
}) => {
  await redSquare(page);
  const moved = await retouch(page, {
    kind: 'move',
    box: AROUND,
    by: [0.5, 0],
    put: { fill: 'texture' },
  });
  expect(moved.did).toBe('Content-aware move');
  const [was, now, between] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
    [0.4, 0.5],
  ]);
  expect(near(was, WHITE, 8), `${was}`).toBe(true);
  expect(near(now, RED, 8), `${now}`).toBe(true);
  expect(near(between, WHITE, 4), `${between}`).toBe(true);
});

test('extend copies it, the original kept', async ({ page }) => {
  await redSquare(page);
  await retouch(page, { kind: 'extend', box: AROUND, by: [0.5, 0] });
  const [kept, copy] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
  ]);
  expect(near(kept, RED, 8), `${kept}`).toBe(true);
  expect(near(copy, RED, 8), `${copy}`).toBe(true);
});

test('patch covers the square with the white beside it, painted over it', async ({
  page,
}) => {
  await redSquare(page);
  const patched = await retouch(page, {
    kind: 'patch',
    strokes: [{ points: [0.15, 0.45, 0.15, 0.55], size: 30, from: null }],
    by: [0.4, 0],
  });
  expect(patched.did).toBe('Patch');
  const [gone] = await colorsAt(page, [[0.15, 0.5]]);
  expect(near(gone, WHITE, 8), `${gone}`).toBe(true);
});

const selectColor = (page: Page, xy: [number, number]) =>
  call(page, 'select_area', {
    photoId: null,
    kind: 'color',
    how: 'replace',
    xy,
    tolerance: 32,
    contiguous: true,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
  });

test('the selection filled from around, or moved: its mask the selected pixels', async ({
  page,
}) => {
  await redSquare(page);
  await selectColor(page, [0.15, 0.5]);
  await retouch(page, {
    kind: 'move',
    by: [0.5, 0],
    put: { fill: 'texture' },
  });
  const [was, now] = await colorsAt(page, [
    [0.15, 0.5],
    [0.65, 0.5],
  ]);
  expect(near(was, WHITE, 8), `${was}`).toBe(true);
  expect(near(now, RED, 8), `${now}`).toBe(true);
  // Selected again where it went, and filled.
  await selectColor(page, [0.65, 0.5]);
  await retouch(page, { kind: 'fill' });
  const [gone] = await colorsAt(page, [[0.65, 0.5]]);
  expect(near(gone, WHITE, 8), `${gone}`).toBe(true);
});
