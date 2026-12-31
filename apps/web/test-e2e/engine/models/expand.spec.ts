import type { Page } from '@playwright/test';

import { expect, stubEraseModel, test } from '../../fixtures';
import {
  addLayer,
  box,
  call,
  near,
  newCanvas,
  output,
  start,
  undo,
} from '../agent';

/*
 * Content-aware expand (Photoshop's Crop with Content-Aware, Canvas Size
 * filled from the picture), as an agent does it: the canvas grows and its
 * new space is filled from the picture by an inpaint layer, one Undo.
 */

const BLUE = [48, 128, 192];

/** A blue picture with a red box in its middle. */
async function picture(page: Page) {
  await start(page);
  await newCanvas(page, 200, 100, '#3080c0');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ff0000',
    placement: box(0.4, 0.3, 0.2, 0.4),
  });
}

const grow = (page: Page, fill: 'texture' | 'model' | null) =>
  call(page, 'canvas_size', {
    photoId: null,
    width: 320,
    height: 100,
    anchor: null,
    color: 'transparent',
    fill,
    reveal: null,
  });

/** The far left and right of the new space, and the red box. */
const POINTS: [number, number][] = [
  [0.03, 0.5],
  [0.97, 0.5],
  [0.5, 0.5],
];

test('a canvas grown with a texture fill has its new space filled from the picture, one Undo', async ({
  page,
}) => {
  await picture(page);
  const grown = await grow(page, 'texture');
  expect(grown.canvas).toEqual({ width: 320, height: 100 });

  const { width, pixels } = await output(page, POINTS);
  expect(width).toBe(320);
  const [left, right, middle] = pixels;
  expect(left[3]).toBe(255);
  expect(right[3]).toBe(255);
  expect(near(left, BLUE, 24)).toBe(true);
  expect(near(right, BLUE, 24)).toBe(true);
  // The picture itself is where it was.
  expect(near(middle, [255, 0, 0], 8)).toBe(true);

  await undo(page);
  expect((await output(page)).width).toBe(200);
});

test('a canvas grown with no fill leaves its new space clear', async ({
  page,
}) => {
  await picture(page);
  await grow(page, null);
  const [left, right] = (await output(page, POINTS)).pixels;
  expect(left[3]).toBe(0);
  expect(right[3]).toBe(0);
});

test('a canvas grown with the remove model has no clear space left', async ({
  page,
}) => {
  await stubEraseModel(page);
  await picture(page);
  await grow(page, 'model');
  const [left, right] = (await output(page, POINTS)).pixels;
  expect(left[3]).toBe(255);
  expect(right[3]).toBe(255);
});
