import type { Page } from '@playwright/test';
import {
  addLayer,
  box,
  call,
  colorsAt,
  newCanvas,
  start,
} from '../engine/agent';
import { expect, settle, test, ui } from '../fixtures';
import { steps, toolIds } from '../screens/add-sheet';

/*
 * ⌘C, ⌘X and ⌘V with layers and with what is selected of the photo
 * (docs/build/items/S-93.md): on the same photo, on another, and from and
 * to other apps by the system's clipboard.
 */

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

const show = (page: Page, photoId: string) =>
  call(page, 'show', { what: 'photo', photoId });
const layers = async (page: Page) =>
  (await toolIds(page)).filter((id) => id !== 'layer:board');
const said = (page: Page, text: string) =>
  expect(page.getByText(text).first()).toBeVisible();

test('a layer copied goes on the same photo and on another, as it was to the pixel', async ({
  page,
}) => {
  await start(page);
  const first = await newCanvas(page, 600, 400, '#ffffff', 'First');
  const star = await addLayer(page, 'layer:shape', {
    shape: 'star',
    fill: '#dd2200',
    placement: box(0.1, 0.2, 0.3, 0.4),
  });
  await call(page, 'select', { photoId: null, id: star.stepId, same: null });
  await settle(page);
  const places: [number, number][] = [
    [0.25, 0.4],
    [0.12, 0.24],
    [0.8, 0.8],
  ];
  const before = await colorsAt(page, places);

  await page.keyboard.press('ControlOrMeta+c');
  await said(page, 'Copied the layer');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => layers(page)).toEqual(['layer:shape', 'layer:shape']);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => layers(page)).toEqual(['layer:shape']);

  await newCanvas(page, 600, 400, '#ffffff', 'Second');
  await settle(page);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => layers(page)).toEqual(['layer:shape']);
  await settle(page);
  expect(await colorsAt(page, places)).toEqual(before);
  // It is a star still, to be set.
  expect(
    (await steps(page)).find(({ toolId }) => toolId === 'layer:shape')?.values,
  ).toMatchObject({ shape: 'star', fill: '#dd2200' });

  // Cut from the first, it is gone from there.
  await show(page, first);
  await call(page, 'select', { photoId: null, id: star.stepId, same: null });
  await settle(page);
  await page.keyboard.press('ControlOrMeta+x');
  await expect.poll(() => layers(page)).toEqual([]);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => layers(page)).toEqual(['layer:shape']);
});

test('what is selected of the photo is copied alone, and other apps get its picture', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 400, 400, '#2266cc', 'Blue');
  await settle(page);
  await call(page, 'select_area', {
    photoId: null,
    kind: 'rect',
    how: 'replace',
    xy: [0.25, 0.25, 0.5, 0.5],
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
    mask: null,
  });
  await settle(page);
  await page.keyboard.press('ControlOrMeta+c');
  await said(page, 'Copied what is selected');
  // The system's clipboard has it as a picture.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const [item] = await navigator.clipboard.read();
        const png = await item?.getType('image/png').catch(() => null);
        return png ? (await createImageBitmap(png)).width : 0;
      }),
    )
    .toBeGreaterThan(100);
  await newCanvas(page, 400, 400, '#ffffff', 'White');
  await settle(page);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await layers(page)).length).toBe(1);
  await settle(page);
  const [middle] = await colorsAt(page, [[0.5, 0.5]]);
  expect(middle.slice(0, 3)).toEqual([0x22, 0x66, 0xcc]);

  // Pasted before the next copy is made, it is that one, not the one before.
  await newCanvas(page, 400, 400, '#cc6622', 'Orange');
  await settle(page);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await layers(page)).length).toBe(1);
  await settle(page);
  const [orange] = await colorsAt(page, [[0.5, 0.5]]);
  expect(orange.slice(0, 3)).toEqual([0xcc, 0x66, 0x22]);
});

test('words and an SVG drawing copied elsewhere come in as layers; what is newer wins', async ({
  page,
}) => {
  await start(page);
  await newCanvas(page, 600, 400, '#ffffff', 'Card');
  const star = await addLayer(page, 'layer:shape', { shape: 'star' });
  await call(page, 'select', { photoId: null, id: star.stepId, same: null });
  await settle(page);
  await page.keyboard.press('ControlOrMeta+c');
  await said(page, 'Copied the layer');

  // Another app was used meanwhile, and words copied there.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.evaluate(() => navigator.clipboard.writeText('Hello there'));
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => layers(page)).toEqual(['layer:shape', 'layer:text']);
  expect(
    (await steps(page)).find(({ toolId }) => toolId === 'layer:text')?.values,
  ).toMatchObject({ text: 'Hello there' });

  await page.evaluate(() =>
    navigator.clipboard.writeText(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="5" height="5" fill="#00aa44"/></svg>',
    ),
  );
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await layers(page)).length).toBe(3);
  const { column } = ui(page);
  await expect(column).toBeVisible();
});

test('several go together, each a layer still, onto a larger photo, the one they are of closed', async ({
  page,
}) => {
  await start(page);
  const first = await newCanvas(page, 600, 400, '#ffffff', 'First');
  const star = await addLayer(page, 'layer:shape', {
    shape: 'star',
    placement: box(0.1, 0.2, 0.2, 0.3),
  });
  const words = await addLayer(page, 'layer:text', {
    text: 'Hello',
    position: 'free',
    placement: box(0.5, 0.5, 0.3, 0.1),
  });
  await call(page, 'select', { photoId: null, id: star.stepId, same: null });
  await settle(page);
  const { layerRows } = ui(page);
  await layerRows.first().click({ modifiers: ['ControlOrMeta'] });
  await page.keyboard.press('ControlOrMeta+c');
  await said(page, 'Copied 2 layers');
  expect(words.stepId).toBeTruthy();
  await newCanvas(page, 1200, 1200, '#ffffff', 'Large');
  await call(page, 'close_photo', { photoId: first });
  await settle(page);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => layers(page)).toEqual(['layer:shape', 'layer:text']);
  const pasted = (await steps(page)).find(
    ({ toolId }) => toolId === 'layer:shape',
  )?.values?.placement as { width: number; height: number };
  // As many pixels as it was: 120 × 120.
  expect(pasted.width * 1200).toBeCloseTo(120, 0);
  expect(pasted.height * 1200).toBeCloseTo(120, 0);
  // Both are picked, to be moved together.
  await expect(ui(page).column.getByRole('heading', { level: 2 })).toHaveText(
    '2 selected',
  );
});
