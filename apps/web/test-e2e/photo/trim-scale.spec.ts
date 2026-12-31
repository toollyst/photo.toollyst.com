import type { Page } from '@playwright/test';
import { addLayer, colorsAt } from '../engine/agent';
import {
  expect,
  expectNoCutText,
  openWithPicker,
  settle,
  type TestFile,
  test,
  ui,
} from '../fixtures';
import { openAdd, toolIds } from '../screens/add-sheet';
import { checked, openImageSize, sizeSteps } from './image-size';

/*
 * Trim and Content-aware scale from the Add sheet (docs/build/items/S-15.md):
 * what is done to the picture under everything on it, one of each, found
 * again by its tile.
 */

/** A striped red block of 340 × 240 on white, at 40, 90 of 640 × 400. */
async function block(page: Page): Promise<TestFile> {
  const bytes = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(640, 400);
    const context = canvas.getContext(
      '2d',
    ) as OffscreenCanvasRenderingContext2D;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, 640, 400);
    context.fillStyle = '#dc2828';
    context.fillRect(40, 90, 340, 240);
    context.fillStyle = '#a01414';
    for (let x = 44; x < 380; x += 8) context.fillRect(x, 90, 4, 240);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 1 });
    return [...new Uint8Array(await blob.arrayBuffer())];
  });
  return {
    name: 'block.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(bytes),
  };
}

async function addImage(page: Page, name: string) {
  const sheet = await openAdd(page);
  await sheet.getByRole('tab', { name: 'Images' }).click();
  await sheet.getByRole('button', { name, exact: true }).click();
  await expect(sheet).toBeHidden();
}

const sizeOf = async (page: Page) => {
  const { size } = await checked(page);
  return [size.width, size.height];
};

async function takeAway(page: Page) {
  await ui(page).column.getByRole('button', { name: 'More' }).click();
  await page.getByRole('menuitem', { name: /Delete|Remove/ }).click();
  await expect.poll(() => toolIds(page)).toEqual([]);
}

test('Trim takes a photo’s empty edges off, is picked again by its tile, changed and taken away', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await block(page)]);
  await addImage(page, 'Trim');
  const { column } = ui(page);
  const values = column.getByRole('region', { name: 'Trim', exact: true });
  await expect(values).toBeVisible();
  const near = (size: number[], width: number, height: number) => {
    expect(Math.abs(size[0] - width), String(size)).toBeLessThanOrEqual(16);
    expect(Math.abs(size[1] - height), String(size)).toBeLessThanOrEqual(16);
  };
  near(await sizeOf(page), 340, 240);
  await settle(page);
  await expectNoCutText(page, 'Trim');

  await page.keyboard.press('Escape');
  await expect(values).toHaveCount(0);
  await addImage(page, 'Trim');
  await expect(values).toBeVisible();
  expect(await toolIds(page)).toEqual(['layer:trim']);
  await column.getByRole('switch', { name: 'Left' }).click();
  await expect.poll(async () => (await sizeOf(page))[0]).toBeGreaterThan(370);
  near(await sizeOf(page), 380, 240);
  await takeAway(page);
  expect(await sizeOf(page)).toEqual([640, 400]);
});

test('Content-aware scale makes the photo narrower round what is in it, once, under its size', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [await block(page)]);
  await addImage(page, 'Content-aware scale');
  const { column } = ui(page);
  const values = column.getByRole('region', {
    name: 'Content-aware scale',
    exact: true,
  });
  await expect(values).toBeVisible();
  const width = values.getByRole('spinbutton', { name: 'Width' });
  await width.fill('75');
  await width.press('Enter');
  await expect.poll(() => sizeOf(page)).toEqual([480, 400]);
  // The empty side gave, not the block: 340 px of it are still red.
  const row = Array.from({ length: 480 }, (_, x): [number, number] => [
    (x + 0.5) / 480,
    0.5,
  ]);
  const red = (await colorsAt(page, row)).filter(
    ([r, g]) => r > 130 && g < 120,
  ).length;
  expect(red).toBeGreaterThan(325);
  await settle(page);
  await expectNoCutText(page, 'Content-aware scale');
  // Out of the field first: Escape in it is the field's.
  await width.blur();
  await page.keyboard.press('Escape');
  await expect(values).toHaveCount(0);

  // A size set after holds, whatever it is changed to; what is laid over
  // the photo may have moved, and it says so.
  const form = await openImageSize(page);
  await form.width.fill('960');
  await form.apply.click();
  await expect(form.dialog).toBeHidden();
  await addImage(page, 'Content-aware scale');
  await expect(values).toBeVisible();
  await expect(width).toHaveValue('75');
  expect((await sizeSteps(page)).map(({ toolId }) => toolId)).toEqual([
    'layer:content-aware-scale',
    'layer:resize',
  ]);
  expect((await sizeOf(page))[0]).toBe(960);
  await addLayer(page, 'layer:shape', {
    placement: { x: 0.4, y: 0.4, width: 0.2, height: 0.2, rotation: 0 },
  });
  await addImage(page, 'Trim');
  await expect(
    page.getByText('What is on the photo may have moved'),
  ).toBeVisible();
});
