import { cubeFile, expect, photo, solidPhoto, test } from '../fixtures';
import {
  addTool,
  call,
  launch,
  newCanvas,
  openImage,
  output,
  paste,
  pasteFile,
  photoOf,
  photos,
  standInLaunchQueue,
  textOf,
} from './agent';

/*
 * Photos as the app holds them: blank canvases, files the system or the
 * clipboard hands over, duplicates, names and closing. Ported from
 * new-canvas, open-with, open-photo, photo-actions and the LUT drops of
 * tools.spec.ts and quick.spec.ts, without their screens.
 */

test('a blank canvas opens at its size, in its color or see-through', async ({
  page,
}) => {
  await page.goto('/');
  const white = await newCanvas(page, 1080, 1920);
  const clear = await newCanvas(page, 640, 360, 'transparent');
  const red = await newCanvas(page, 1280, 720, '#ff0000', 'Thumbnail');
  expect(await photos(page)).toEqual([
    expect.objectContaining({
      photoId: white,
      name: 'Canvas 1080×1920.png',
      width: 1080,
      height: 1920,
    }),
    expect.objectContaining({ photoId: clear, width: 640, height: 360 }),
    expect.objectContaining({
      photoId: red,
      name: 'Thumbnail 1280×720.png',
    }),
  ]);
  expect((await output(page, [[0.5, 0.5]], white)).pixels[0]).toEqual([
    255, 255, 255, 255,
  ]);
  expect((await output(page, [[0.5, 0.5]], clear)).pixels[0][3]).toBe(0);
  expect((await output(page, [[0.5, 0.5]], red)).pixels[0]).toEqual([
    255, 0, 0, 255,
  ]);
});

test('photos the system opens the installed app with open as photos', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  await page.goto('/');
  // Handed over before the app listens, they wait for it.
  await launch(page, [photo('first.png', 80, 60), photo('second.png', 80, 60)]);
  await expect
    .poll(async () => (await photos(page)).map((each) => each.name))
    .toEqual(['first.png', 'second.png']);
  // Later ones join the photos already open.
  await launch(page, [photo('third.png', 80, 60)]);
  await expect
    .poll(async () => (await photos(page)).map((each) => each.name))
    .toEqual(['first.png', 'second.png', 'third.png']);
});

test('a pasted image opens, and pasted text does nothing', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  const pasted = await pasteFile(page, photo('pasted.png', 120, 80));
  expect((await photos(page))[0]).toMatchObject({
    photoId: pasted,
    name: 'pasted.png',
    width: 120,
    height: 80,
  });
  await page.evaluate(() => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', 'hello');
    document.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, clipboardData: transfer }),
    );
  });
  await paste(page, [
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') },
  ]);
  // Nothing more opens.
  await page.waitForTimeout(500);
  expect(await photos(page)).toHaveLength(1);
});

test('a pasted .cube LUT goes on the photo being edited', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => '__photoE2E' in window);
  // Nothing to put it on yet: nothing opens.
  await paste(page, [cubeFile()]);
  await page.waitForTimeout(500);
  expect(await photos(page)).toEqual([]);

  const color = await openImage(
    page,
    solidPhoto('color.png', 120, 80, [200, 100, 40]),
  );
  await paste(page, [cubeFile()]);
  await expect
    .poll(async () => textOf(await photoOf(page, color)))
    .toContain('apply-lut');
  expect((await output(page, [[0.5, 0.5]], color)).pixels[0]).toEqual([
    55, 155, 215, 255,
  ]);
});

test('a duplicate keeps the layers and is the photo edited next', async ({
  page,
}) => {
  await page.goto('/');
  const beach = await openImage(page, photo('beach.png'));
  await openImage(page, photo('other.png'));
  await addTool(page, 'invert-colors', null, beach);
  const copy = (await call(page, 'duplicate_photo', { photoId: beach }))
    .photoId as string;
  const listed = await call(page, 'list_photos', {}, 'ask');
  expect(listed.editing).toBe(copy);
  const list = await photos(page);
  expect(list.map((each) => each.name)).toEqual([
    'beach.png',
    'other.png',
    'beach copy.png',
  ]);
  expect(list[2]).toMatchObject({ photoId: copy, steps: 1 });
  expect(textOf(await photoOf(page, copy))).toContain('invert-colors');

  await call(page, 'rename_photo', { photoId: copy, name: 'Variant B.png' });
  expect((await photos(page))[2].name).toBe('Variant B.png');
});

test('a picture an agent brings opens, and goes on another photo', async ({
  page,
}) => {
  await page.goto('/');
  const beach = await openImage(page, photo('beach.png'));
  const logo = await openImage(page, solidPhoto('logo', 40, 20, [10, 200, 10]));
  expect((await photos(page))[1]).toMatchObject({
    photoId: logo,
    name: 'logo.png',
  });
  await call(page, 'add_layer', {
    photoId: beach,
    toolId: 'layer:image',
    values: { photos: [logo] },
    layerId: null,
  });
  expect(textOf(await photoOf(page, beach))).toContain('layer:image');

  await call(page, 'close_photo', { photoId: logo });
  expect((await photos(page)).map((each) => each.photoId)).toEqual([beach]);
});
