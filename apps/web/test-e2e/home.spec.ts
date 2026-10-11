import type { Page } from '@playwright/test';

import {
  callTool,
  dragFiles,
  expect,
  expectNoCutText,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openPhotoCount,
  openWithPicker,
  pasteFiles,
  photo,
  test,
  ui,
} from './fixtures';

/*
 * Home (designs 01, 01b, 02, 18): what the studio shows while nothing is
 * open. The question, the two ways in (Open a photo ⌘O, New canvas ⌘N),
 * Recent and Samples, and the route's own text below.
 */

/** Back to Home from the editor, as the top bar's name does. */
async function goHome(page: Page) {
  await ui(page).topBar.getByRole('button', { name: 'Toollyst Photo' }).click();
  await expect(ui(page).home).toBeVisible();
}

test('Home shows the question and the ways in, and nothing under the samples', async ({
  page,
  request,
}) => {
  const { home, openPhoto, newCanvas } = ui(page);
  await page.goto('/');
  await expect(page).toHaveTitle(/Toollyst Photo/);
  await expect(home.getByText('What are we making?')).toBeVisible();
  await expect(openPhoto).toBeVisible();
  await expect(newCanvas).toBeVisible();
  // Nothing kept yet: the samples, with no tabs to choose.
  await expect(home.getByRole('heading', { name: 'Samples' })).toBeVisible();
  await expect(ui(page).shelf).toHaveCount(0);
  await expect(home.getByText('No samples yet')).toBeVisible();
  // Home is the studio's, as designed: no site text under the samples.
  await expect(home.locator('article')).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Home');

  const html = await (await request.get('/')).text();
  for (const words of ['What are we making?', 'Open a photo']) {
    expect(html).toContain(words);
  }
  // What search engines read about the site and the app stays.
  expect(html).toContain('"WebApplication"');
  expect(html).not.toContain('Are my photos uploaded?');
});

test('a tool page’s FAQ answers open and close', async ({ page }) => {
  await page.goto('/tools/flip-image');
  const question = page.getByText('Are my photos uploaded?');
  const answer = page.getByText(/^No\. The photo is flipped/);
  await question.scrollIntoViewIfNeeded();
  await expect(answer).toBeHidden();
  await question.click();
  await expect(answer).toBeVisible();
  await question.click();
  await expect(answer).toBeHidden();
});

test('a photo opens from the picker, and the name shows whole or shortened in the top bar', async ({
  page,
}) => {
  const { topBar, home } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo(LONG_NAME, 640, 400)]);
  await expect(home).toBeHidden();
  // A long name loses its middle, never its ends, and never spills.
  const title = topBar.getByRole('heading', { level: 1 });
  await expect(title).toHaveAttribute('title', LONG_NAME);
  await expect(title).toContainText('IMG2026');
  await expect(title).toContainText('…');
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'editor with a long name');

  await goHome(page);
  // ⌘O opens the picker too.
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.keyboard.press('ControlOrMeta+o'),
  ]);
  await chooser.setFiles([photo('second.png')]);
  await expect.poll(() => openPhotoCount(page)).toBe(2);
  await expect(topBar.getByRole('heading', { level: 1 })).toHaveText(
    'second.png',
  );
});

test('dragging photos over Home shows where they go, and dropping opens them', async ({
  page,
}) => {
  const { home, dropOverlay, topBar } = ui(page);
  await page.goto('/');
  await dragFiles(home, [photo('left.png')], 'leave');
  await expect(dropOverlay).toBeHidden();
  await dragFiles(home, [photo('cancelled.png')], 'none');
  await expect(dropOverlay).toBeVisible();
  await dragFiles(home, [photo('cancelled.png')], 'cancel');
  await expect(dropOverlay).toBeHidden();
  expect(await openPhotoCount(page)).toBe(0);

  await dragFiles(home, [photo('dropped.png')]);
  await expect(dropOverlay).toBeHidden();
  await expect(topBar.getByRole('heading', { level: 1 })).toHaveText(
    'dropped.png',
  );
});

test('a pasted photo opens on Home, and pasted text does nothing', async ({
  page,
}) => {
  await page.goto('/');
  await pasteFiles(page, [
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') },
  ]);
  expect(await openPhotoCount(page)).toBe(0);
  await expect(ui(page).home).toBeVisible();
  await pasteFiles(page, [photo('pasted.png')]);
  await expect(ui(page).topBar.getByRole('heading', { level: 1 })).toHaveText(
    'pasted.png',
  );
});

test('New canvas: a size and a background, said back in one line, then Create', async ({
  page,
}) => {
  const { newCanvas, editor } = ui(page);
  await page.goto('/');
  // ⌘N opens it; Cancel closes it.
  await page.keyboard.press('ControlOrMeta+n');
  const dialog = page.getByRole('dialog', { name: 'New canvas' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();

  await newCanvas.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: /^Custom/ }).click();
  await dialog.getByLabel('Width (px)').fill('640');
  await dialog.getByLabel('Height (px)').fill('480');
  await dialog.getByRole('button', { name: 'Black' }).click();
  await expect(dialog).toContainText('black background');
  await expect(dialog).toContainText('640');
  await expectNoCutText(page, 'New canvas');
  await dialog.getByRole('button', { name: 'Create' }).click();
  await expect(dialog).toBeHidden();
  await expect(editor).toBeVisible();
  const { photos } = (await callTool(page, 'list_photos', {}, 'ask')).data as {
    photos: { width: number; height: number }[];
  };
  expect(photos).toEqual([
    expect.objectContaining({ width: 640, height: 480 }),
  ]);
});

test('Recent keeps a work once it is edited, and opens it again', async ({
  page,
}) => {
  const { recent, shelf, layerRows } = ui(page);
  await page.goto('/');
  const file = photo(LONG_NAME, 640, 400);
  await openWithPicker(page, [file]);
  await page.keyboard.press('t');
  await expect(layerRows).toHaveCount(2);
  await goHome(page);

  // Recent and Samples, Recent first, with the work's card.
  await expect(shelf.getByRole('tab', { name: /^Recent/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const card = recent.getByRole('button', {
    name: new RegExp(`^${LONG_NAME}`),
  });
  await expect(card).toBeVisible();
  await card.hover();
  await expectNoHorizontalOverflow(page);
  await expectNoCutText(page, 'Recent');
  // Still open: it shows again right away.
  await card.click();
  await expect(layerRows).toHaveCount(2);

  // After a reload only the settings are kept: the photo is picked again.
  // The address names the work, so it asks at once, over Home.
  await expect(page).toHaveURL(/\/works\/[\w-]+$/);
  await page.reload();
  const ask = page.getByRole('dialog', { name: 'Pick the photo again' });
  await expect(ask).toBeVisible();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    ask.getByRole('button', { name: 'Pick the photo' }).click(),
  ]);
  await chooser.setFiles([file]);
  await expect(ask).toBeHidden();
  await expect(layerRows).toHaveCount(2);
  const layers = (
    await callTool(page, 'get_photo', { photoId: null, detail: null }, 'ask')
  ).data.layers as unknown[];
  expect(JSON.stringify(layers)).toContain('layer:text');
});

test('a work leaves Recent from its menu', async ({ page }) => {
  const { recent, shelf } = ui(page);
  await page.goto('/');
  await openWithPicker(page, [photo('kept.png')]);
  await page.keyboard.press('t');
  await goHome(page);
  const card = recent.getByRole('button', { name: /^kept\.png/ });
  await expect(card).toBeVisible();
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Recent' }).click();
  await expect(card).toHaveCount(0);
  // Nothing kept any more: Home is as on the first visit.
  await expect(shelf).toHaveCount(0);
  await expect(
    ui(page).home.getByRole('heading', { name: 'Samples' }),
  ).toBeVisible();
});
