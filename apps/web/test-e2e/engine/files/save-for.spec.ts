import type { Page } from '@playwright/test';

import { expect, photo, test } from '../../fixtures';
import { addLayer, decode, exported, openImage, undo } from '../agent';

/*
 * Save for (Original, Instagram 1080 px wide, Small 1280 px on the long
 * side): the finished file made again for where it is going, as export
 * hands it over. Ported from quick.spec.ts without its screens. When the
 * photo's own layers chose a size or a format, Save for keeps them.
 */

/** The file for `saveFor`: its name, type and size. */
async function fileFor(
  page: Page,
  saveFor: 'original' | 'instagram' | 'small',
) {
  const file = await exported(page, { saveFor });
  const { width, height } = await decode(page, file);
  return { name: file.name, mimeType: file.mimeType, size: [width, height] };
}

test('Save for makes the file for where it is going', async ({ page }) => {
  // Each file is a 2000×1500 photo encoded again: slow on a busy machine.
  test.setTimeout(60_000);
  await page.goto('/');
  await openImage(page, photo('big.png', 2000, 1500));
  expect(await fileFor(page, 'original')).toEqual({
    name: expect.stringMatching(/\.png$/),
    mimeType: 'image/png',
    size: [2000, 1500],
  });
  expect(await fileFor(page, 'instagram')).toEqual({
    name: expect.stringMatching(/\.jpg$/),
    mimeType: 'image/jpeg',
    size: [1080, 810],
  });
  expect(await fileFor(page, 'small')).toEqual({
    name: expect.stringMatching(/\.jpg$/),
    mimeType: 'image/jpeg',
    size: [1280, 960],
  });
});

test('Save for only sizes the file the layers chose, and never enlarges', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await openImage(page, photo('big.png', 2000, 1500));

  // At most 1920 px, sharpened, saved as a WebP; made for Instagram, it is
  // still one.
  const forWeb = [
    await addLayer(page, 'layer:resize', {
      mode: 'longest',
      longest: 1920,
      enlarge: false,
    }),
    await addLayer(page, 'layer:sharpen', { amount: 40, radius: 0.7 }),
    await addLayer(page, 'layer:encode', {
      format: 'image/webp',
      quality: 80,
    }),
  ];
  const webp = (size: number[]) =>
    expect.objectContaining({ mimeType: 'image/webp', size });
  expect(await fileFor(page, 'original')).toEqual(webp([1920, 1440]));
  expect(await fileFor(page, 'instagram')).toEqual(webp([1080, 810]));
  expect(await fileFor(page, 'small')).toEqual(webp([1280, 960]));

  // A round profile picture keeps its see-through corners, and at 800 px
  // it is already small enough: it is not blown up to 1080.
  for (const _ of forWeb) await undo(page);
  await addLayer(page, 'layer:crop', { aspect: '1:1' });
  await addLayer(page, 'layer:border', {
    size: 0,
    radius: 50,
    color: 'transparent',
  });
  await addLayer(page, 'layer:encode', { format: 'image/png' });
  await addLayer(page, 'layer:resize', {
    mode: 'longest',
    longest: 800,
    enlarge: false,
  });
  await addLayer(page, 'layer:adjust', { brightness: 5, vibrance: 10 });
  const round = await fileFor(page, 'instagram');
  expect(round).toEqual({
    name: expect.stringMatching(/\.png$/),
    mimeType: 'image/png',
    size: [800, 800],
  });
});
