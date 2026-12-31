import type { Page } from '@playwright/test';

import { expect, test } from '../../fixtures';
import {
  addLayer,
  box,
  exported,
  newCanvas,
  openImage,
  output,
  start,
} from '../agent';

/*
 * GIF and PNG-8, as Photoshop's Save for Web writes them: the output in a
 * palette of at most 256 colors (fewer when asked), see-through kept. The
 * files open again with the colors drawn.
 */

/** A photo of two flat colors on a see-through canvas. */
async function flatArt(page: Page) {
  const photo = await newCanvas(page, 200, 100, 'transparent');
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#20a040',
    placement: box(0, 0, 0.5, 1),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#ffcc00',
    placement: box(0.5, 0, 0.25, 1),
  });
  return photo;
}

test('a photo saves as a GIF in the colors asked for, and opens again', async ({
  page,
}) => {
  await start(page);
  const photo = await flatArt(page);
  await addLayer(page, 'layer:encode', {
    format: 'image/gif',
    colors: 16,
    dither: false,
  });
  const file = await exported(page, { photoId: photo });
  expect(file.mimeType).toBe('image/gif');
  expect(file.name).toMatch(/\.gif$/);
  expect(file.bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a');
  // A table of 16 colors at most: 2^(n + 1) with n in the low bits.
  expect(2 << (file.bytes[10] & 7)).toBeLessThanOrEqual(16);

  const back = await openImage(page, {
    name: 'back.gif',
    mimeType: 'image/gif',
    buffer: file.bytes,
  });
  const [green, yellow, clear] = await output(
    page,
    [
      [0.25, 0.5],
      [0.6, 0.5],
      [0.9, 0.5],
    ],
    back,
  ).then((read) => read.pixels);
  expect(green).toEqual([32, 160, 64, 255]);
  expect(yellow).toEqual([255, 204, 0, 255]);
  expect(clear[3]).toBe(0);
});

test('a photo saves as PNG-8: a palette PNG, see-through kept', async ({
  page,
}) => {
  await start(page);
  const photo = await flatArt(page);
  await addLayer(page, 'layer:encode', { format: 'image/png', png8: true });
  const file = await exported(page, { photoId: photo });
  expect(file.mimeType).toBe('image/png');
  // IHDR: 8 bits an index, color type 3 (palette).
  expect([file.bytes[24], file.bytes[25]]).toEqual([8, 3]);

  const back = await openImage(page, {
    name: 'back.png',
    mimeType: 'image/png',
    buffer: file.bytes,
  });
  const [green, clear] = await output(
    page,
    [
      [0.25, 0.5],
      [0.9, 0.5],
    ],
    back,
  ).then((read) => read.pixels);
  expect(green).toEqual([32, 160, 64, 255]);
  expect(clear[3]).toBe(0);
  // Full-color PNG as before, unless asked.
  const full = await newCanvas(page, 50, 50, '#ffffff');
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  const plain = await exported(page, { photoId: full });
  expect(plain.bytes[25]).not.toBe(3);
});
