import type { Page } from '@playwright/test';

import { expect, pixelPng, test } from '../../fixtures';
import {
  addLayer,
  exported,
  openImage,
  photoOf,
  setValues,
  start,
} from '../agent';

/*
 * The one order of what is done to the photo itself (docs/build S-15): a
 * lens correction is worked out from the whole picture the lens drew, so it
 * is the same picture whether it is turned on before the photo is cropped
 * and turned or after.
 */

/** Blocks of their own colors, so any other place reads as another color. */
const blocks = () => ({
  name: 'blocks.png',
  mimeType: 'image/png',
  buffer: pixelPng(240, 160, (x, y) => {
    const [i, j] = [Math.floor(x / 20), Math.floor(y / 20)];
    return [(i * 37) % 256, (j * 53) % 256, ((i + j) * 29) % 256];
  }),
});

/** The photo's file: a PNG's stays one, so nothing is lost in it. */
const file = async (page: Page) => (await exported(page)).bytes;

type Added = { stepId: string };

const LENS = { distortion: 60, vertical: -25, vignette: 40 };
const CROP = {
  area: { x: 0.45, y: 0.1, width: 0.5, height: 0.6 },
  aspect: 'free',
};

/** What is done to the photo itself by its tool, lowest first, as an agent reads it. */
async function tools(page: Page): Promise<string[]> {
  const photo = (await photoOf(page)) as { canvas: { toolId: string }[] };
  return photo.canvas.map(({ toolId }) => toolId);
}

test('a lens corrected after the crop and the turn is the photo corrected before them, and off it is as it was', async ({
  page,
}) => {
  await start(page);
  await openImage(page, blocks());
  await addLayer(page, 'layer:lens-correction', LENS);
  await addLayer(page, 'layer:transform', { rotate: 90, angle: 3 });
  await addLayer(page, 'layer:crop', CROP);
  const before = await file(page);

  await openImage(page, blocks());
  const { stepId: cropId } = (await addLayer(
    page,
    'layer:crop',
    CROP,
  )) as Added;
  await addLayer(page, 'layer:transform', { rotate: 90, angle: 3 });
  // Its frame went with the photo: put on the turned one as the other's is.
  await setValues(page, cropId, CROP);
  const plain = await file(page);
  const { stepId } = (await addLayer(
    page,
    'layer:lens-correction',
    LENS,
  )) as Added;
  expect((await file(page)).equals(before)).toBe(true);
  expect(await tools(page)).toEqual([
    'layer:lens-correction',
    'layer:transform',
    'layer:crop',
  ]);
  await setValues(page, stepId, { distortion: 0, vertical: 0, vignette: 0 });
  expect((await file(page)).equals(plain)).toBe(true);
});
