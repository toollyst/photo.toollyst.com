import type { Page } from '@playwright/test';

import { addLayer } from '../engine/agent';
import {
  callTool,
  expect,
  expectNoHorizontalOverflow,
  openWithPicker,
  settle,
  test,
  ui,
} from '../fixtures';
import { importDrawn, libraryOf } from '../home/library';
import { scene } from '../screens/add-sheet';
import { grays, keptOf, notice } from './put-on-photos';

/*
 * Values of many photos moved a little at a time, each from where it is
 * (docs/build/items/N-26.md); the edits of the photo shown before; and a
 * photo changed for what it is compared with.
 */

// The files imported are found again when a work opens.
test.use({ diskProfile: true });

const panelOf = (page: Page) => page.locator('[data-little-panel]');

const press = (page: Page, name: string) =>
  panelOf(page).getByRole('button', { name, exact: true }).click();

const ready = (page: Page) =>
  expect(panelOf(page)).toHaveAttribute('aria-busy', 'false');

const exposureOf = async (page: Page, name: string) =>
  (await keptOf(page, name)).find(({ toolId }) => toolId === 'layer:adjust')
    ?.values.exposure ?? 0;

test('each moves from where it is, presses in a row are all counted, and one undo takes them back', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(80, 120));
  await libraryOf(page).press('gray-0').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('d');
  await expect(panelOf(page)).toBeVisible();
  // One of them alone, then both.
  await libraryOf(page).press('gray-1').click();
  await expect(panelOf(page)).toContainText('1 photo');
  await press(page, 'Exposure: much less');
  await ready(page);
  await expect.poll(() => exposureOf(page, 'gray-0.png')).toBe(-50);
  expect(await exposureOf(page, 'gray-1.png')).toBe(0);
  await libraryOf(page).press('gray-1').click();
  await expect(panelOf(page)).toContainText('2 photos');
  for (let i = 0; i < 3; i++) await press(page, 'Exposure: a little more');
  await press(page, 'Contrast: much more');
  await expect(
    panelOf(page).locator('[data-little="exposure"] [data-by]'),
  ).toHaveText('+1');
  await ready(page);
  await expect.poll(() => exposureOf(page, 'gray-0.png')).toBe(0);
  await expect.poll(() => exposureOf(page, 'gray-1.png')).toBe(50);
  await panelOf(page).getByRole('button', { name: 'Close' }).click();
  await expect(panelOf(page)).toHaveCount(0);
  await notice(page, '2 photos changed a little')
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(notice(page, '2 photos are as they were')).toBeVisible();
  expect(await exposureOf(page, 'gray-0.png')).toBe(-50);
  expect(await exposureOf(page, 'gray-1.png')).toBe(0);
});

test('a press is taken back in the panel; at its end a value stays and it is said', async ({
  page,
}) => {
  await page.goto('/');
  await importDrawn(page, grays(80, 120));
  await libraryOf(page).press('gray-0').focus();
  await page.keyboard.press('d');
  for (let i = 0; i < 5; i++) await press(page, 'Contrast: much more');
  await ready(page);
  await libraryOf(page).press('gray-0').focus();
  await page.keyboard.press('ControlOrMeta+a');
  await expect(panelOf(page)).toContainText('2 photos');
  await press(page, 'Contrast: much more');
  await expect(panelOf(page).getByRole('status')).toContainText(
    '1 of 2 changed',
  );
  const contrast = async (name: string) =>
    (await keptOf(page, name)).find(({ toolId }) => toolId === 'layer:adjust')
      ?.values.contrast ?? 0;
  expect(await contrast('gray-0.png')).toBe(100);
  expect(await contrast('gray-1.png')).toBe(20);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => contrast('gray-1.png')).toBe(0);
  expect(await contrast('gray-0.png')).toBe(100);
  await expectNoHorizontalOverflow(page);
});

const listed = async (page: Page) =>
  (await callTool(page, 'list_photos', {})).data as unknown as {
    photos: { photoId: string }[];
    editing: string;
  };

const values = async (page: Page, photoId: string) =>
  JSON.stringify(
    await callTool(page, 'get_photo', { photoId, detail: 'layers' }),
  );

test('the edits of the photo shown before go on this one by a key', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene(), scene()]);
  await settle(page);
  const { photos, editing } = await listed(page);
  const other = photos.find(({ photoId }) => photoId !== editing);
  if (!other) throw new Error('one photo');
  await addLayer(page, 'layer:adjust', { contrast: 37 });
  await callTool(page, 'show', {
    what: 'photo',
    photoId: other.photoId,
  });
  await settle(page);
  await page.keyboard.press('ControlOrMeta+Alt+v');
  await expect(notice(page, 'Edits pasted on 1 photo')).toBeVisible();
  expect(await values(page, other.photoId)).toContain('37');
});

test('compared, the photo and what it was change places and back', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [scene()]);
  await settle(page);
  const { editing } = await listed(page);
  await addLayer(page, 'layer:adjust', { contrast: 37 });
  await page.keyboard.press('y');
  const bar = page.locator('[data-compare-bar]');
  const swap = async () => {
    await bar.getByRole('button', { name: /^Compared with/ }).click();
    await page.getByRole('menuitem', { name: 'Swap before and after' }).click();
  };
  await swap();
  await expect.poll(() => values(page, editing)).not.toContain('37');
  await swap();
  await expect.poll(() => values(page, editing)).toContain('37');
  await bar.getByRole('button', { name: /^Compared with/ }).click();
  await page.getByRole('menuitem', { name: 'As it is now' }).click();
  await expect(
    bar.getByRole('button', { name: 'Compared with: As opened' }),
  ).toHaveCount(0);
  await expect(ui(page).column).toBeVisible();
});
