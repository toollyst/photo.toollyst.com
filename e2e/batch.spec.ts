import { readFile } from 'node:fs/promises';

import { expect, openWithPicker, photo, test, ui, zipNames } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('steps copy to every other photo and undo in one go', async ({ page }) => {
  const { toolsPanel, stepsPanel, photosPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('a.png'), photo('b.png'), photo('c.png')]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await stepsPanel
    .getByRole('button', { name: 'Use these layers on all photos' })
    .click();
  await expect(page.getByText('Layers copied to 2 photos')).toBeVisible();

  await photosPanel.getByRole('button', { name: /^a\.png/ }).click();
  await expect(stepsPanel).toContainText('Resize Image');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(canvas).toContainText('160×100');

  await page
    .locator('[data-slot="toast"]')
    .getByRole('button', { name: 'Undo' })
    .click();
  await expect(stepsPanel).not.toContainText('Resize Image');
  await photosPanel.getByRole('button', { name: /^b\.png/ }).click();
  await expect(stepsPanel).not.toContainText('Resize Image');
});

test('copying is offered only with another photo and some steps', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel } = ui(page);
  const copy = stepsPanel.getByRole('button', {
    name: 'Use these layers on all photos',
  });
  await openWithPicker(page, [photo('a.png')]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await expect(copy).toHaveCount(0);
  await openWithPicker(
    page,
    [photo('b.png')],
    ui(page).photosPanel.getByRole('button', { name: 'Open photo' }),
  );
  // The new photo has no steps yet: the button keeps its room but hides.
  await expect(copy).toBeHidden();
  await toolsPanel.getByRole('button', { name: 'Rotate & Flip' }).click();
  await expect(copy).toBeVisible();
});

test('steps that combine photos stay with their own photo', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, photosPanel } = ui(page);
  await openWithPicker(page, [photo('a.png'), photo('b.png')]);
  await toolsPanel.getByRole('button', { name: 'Merge Images' }).click();
  await toolsPanel
    .getByRole('button', { name: 'Black & White', exact: true })
    .click();
  await stepsPanel
    .getByRole('button', { name: 'Use these layers on all photos' })
    .click();
  await expect(
    page.getByText('Layers that combine photos stay with this one.'),
  ).toBeVisible();

  await photosPanel.getByRole('button', { name: /^a\.png/ }).click();
  await expect(stepsPanel).toContainText('Black & White');
  await expect(stepsPanel).not.toContainText('Merge Images');
});

test('every output downloads in one ZIP, named after the photos', async ({
  page,
}) => {
  const { toolsPanel, photosPanel } = ui(page);
  const all = photosPanel.getByRole('button', { name: /^Download all/ });
  await openWithPicker(page, [photo('same.png')]);
  await expect(all).toHaveCount(0);
  await openWithPicker(
    page,
    [photo('same.png'), photo('pano.png', 600, 200)],
    photosPanel.getByRole('button', { name: 'Open photo' }),
  );
  await toolsPanel.getByRole('button', { name: 'Carousel Splitter' }).click();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    all.click(),
  ]);
  expect(download.suggestedFilename()).toBe('photos.zip');
  const names = zipNames(await readFile(await download.path()));
  expect(names).toEqual([
    'same.png',
    'same-2.png',
    'pano-01.png',
    'pano-02.png',
    'pano-03.png',
  ]);
  await expect(page.getByText('5 files saved as a ZIP')).toBeVisible();
});

test('⌘K offers the batch actions once there are several photos', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await openWithPicker(page, [photo('a.png'), photo('b.png')]);
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await page.keyboard.press('ControlOrMeta+k');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').fill('all photos');
  await expect(
    dialog.getByRole('option', { name: 'Use these layers on all photos' }),
  ).toBeVisible();
  await expect(
    dialog.getByRole('option', { name: 'Download all photos (ZIP)' }),
  ).toBeVisible();
});
