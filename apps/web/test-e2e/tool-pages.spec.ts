import type { Page } from '@playwright/test';

import {
  callTool,
  expect,
  openWithPicker,
  pasteFiles,
  photo,
  test,
  ui,
} from './fixtures';

/** The tools on the open photo, wherever they sit (canvas, layers, export). */
const toolsOn = async (page: Page) =>
  JSON.stringify(
    (await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask'))
      .data,
  );

test('a photo opened on a tool page gets that tool as a layer, with its bar', async ({
  page,
}) => {
  const { layerRows, selectionBar } = ui(page);
  await page.goto('/tools/blur-image');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Blur an image' }),
  ).toBeAttached();

  await openWithPicker(page, [photo()]);
  await expect(layerRows).toHaveCount(2);
  expect(await toolsOn(page)).toContain('blur-image');
  // Its pinned settings, beside it.
  await expect(selectionBar).toHaveAttribute('data-bar', 'tool');
  await expect(
    selectionBar.getByRole('region', { name: 'Blur Image' }),
  ).toBeVisible();
});

test('a canvas tool from its page sets the photo’s canvas', async ({
  page,
}) => {
  await page.goto('/tools/resize-image');
  await openWithPicker(page, [photo()]);
  // A canvas step: no layer row.
  await expect(ui(page).layerRows).toHaveCount(1);
  expect(await toolsOn(page)).toContain('resize-image');
});

test('a pasted photo on a tool page starts with that tool too', async ({
  page,
}) => {
  await page.goto('/tools/crop-image');
  await pasteFiles(page, [photo()]);
  expect(await toolsOn(page)).toContain('crop-image');
});

test('the tools list links to every tool page', async ({ page }) => {
  await page.goto('/tools');
  await page
    .getByRole('link', { name: /^Crop Image/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/tools\/crop-image$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Crop an image' }),
  ).toBeAttached();
});

test('a link in a page’s text shows the next page’s text from its top', async ({
  page,
}) => {
  await page.goto('/tools');
  const link = ui(page)
    .home.getByRole('link', { name: /^Crop Image/ })
    .first();
  await link.scrollIntoViewIfNeeded();
  await link.click();
  await expect(page).toHaveURL(/\/tools\/crop-image$/);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Crop an image' }),
  ).toBeInViewport();
});

test('leaving a tool page stops adding its tool', async ({ page }) => {
  await page.goto('/tools/resize-image');
  await page
    .getByRole('navigation', { name: 'Breadcrumb' })
    .getByRole('link', { name: 'Home' })
    .click();
  await expect(page).toHaveURL(/\/$/);

  // Home's ways in, back at its top.
  await page
    .locator('.home-scroll')
    .evaluate((scroller) => scroller.scrollTo({ top: 0 }));
  await openWithPicker(page, [photo()]);
  await expect(ui(page).layerRows).toHaveCount(1);
  expect(await toolsOn(page)).not.toContain('resize-image');
});
