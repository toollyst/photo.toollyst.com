import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputSettings,
  pasteFiles,
  photo,
  test,
  ui,
} from './fixtures';

/*
 * Two tabs of the site share localStorage and the browser storage (OPFS).
 * When a tab comes back to the front, it catches up with the other one.
 */

/** Brings a tab to the front, as switching browser tabs does. */
async function resume(page: Page) {
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
}

async function secondTab(page: Page) {
  const other = await page.context().newPage();
  await other.goto('/');
  return other;
}

async function turnHistoryOn(page: Page) {
  const { historyStatus } = ui(page);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
}

async function turnHistoryOff(page: Page) {
  const { historyStatus } = ui(page);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
}

/** How many photos are in the browser storage right now. */
function savedPhotoCount(page: Page) {
  return page.evaluate(async () => {
    try {
      const root = await navigator.storage.getDirectory();
      const history = await root.getDirectoryHandle('history');
      const photos = (await history.getDirectoryHandle(
        'photos',
      )) as unknown as {
        keys(): AsyncIterable<string>;
      };
      let count = 0;
      for await (const _ of photos.keys()) count++;
      return count;
    } catch {
      return 0;
    }
  });
}

/** Saving waits for a short pause after each change. */
const saved = (page: Page) => page.waitForTimeout(1200);

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the layout and theme follow changes made in another tab', async ({
  page,
}) => {
  const other = await secondTab(page);
  await page.keyboard.press('ControlOrMeta+Shift+Digit3');
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name: 'Dark', exact: true }).click();
  await expect(ui(page).toolsPanel).toBeHidden();

  await resume(other);
  await expect(ui(other).toolsPanel).toBeHidden();
  await expect(other.locator('html')).toHaveClass(/dark/);
});

test('turning history off in another tab stops this tab from saving', async ({
  page,
}) => {
  const { toolsPanel } = ui(page);
  await openWithPicker(page, [photo('kept.png')]);
  await turnHistoryOn(page);

  const other = await secondTab(page);
  await expect(ui(other).photoRows).toHaveCount(1);
  await turnHistoryOff(other);
  expect(await savedPhotoCount(other)).toBe(0);

  // Still in the background: an edit here must not write the photo back.
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await saved(page);
  expect(await savedPhotoCount(page)).toBe(0);
  await expect(ui(page).historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
  // The photo stays open here.
  await expect(ui(page).photoRows).toHaveCount(1);
  await expect(
    page.getByText('History was turned off in another tab'),
  ).toBeVisible();
});

test('turning history on in another tab saves the photos open here too', async ({
  page,
}) => {
  await openWithPicker(page, [photo('here.png')]);
  const other = await secondTab(page);
  await openWithPicker(other, [photo('there.png')]);
  await turnHistoryOn(other);

  await resume(page);
  const { photoRows, historyStatus } = ui(page);
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  await expect(photoRows).toHaveCount(2);
  await expect.poll(() => savedPhotoCount(page)).toBe(2);

  await turnHistoryOff(page);
});

test('photos added, edited and removed in another tab show up here', async ({
  page,
}) => {
  const { photoRows } = ui(page);
  await openWithPicker(page, [photo('shared.png')]);
  await turnHistoryOn(page);
  const other = await secondTab(page);
  const there = ui(other);
  await expect(there.photoRows).toHaveCount(1);

  await pasteFiles(other, [photo('new.png')]);
  await other.getByRole('tab', { name: 'shared.png' }).click();
  await there.toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await saved(other);
  await expect(there.historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  await expect.poll(() => savedPhotoCount(other)).toBe(2);

  await resume(page);
  await expect(photoRows).toHaveText([/shared\.png.*1 layer/, /new\.png/]);
  // The edited photo was open here; it shows the new step right away.
  await expect(await outputSettings(page)).toContainText('Resize Image');

  await resume(other);
  const row = there.photoRows.filter({ hasText: 'new.png' });
  await row.hover();
  await row.getByRole('button', { name: 'Remove new.png' }).click();
  await other
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();
  await saved(other);

  await resume(page);
  await expect(photoRows).toHaveCount(1);
  await turnHistoryOff(page);
});

test('the workspace saved is the one of the tab used last', async ({
  page,
}) => {
  await openWithPicker(page, [photo('one.png'), photo('two.png')]);
  await turnHistoryOn(page);
  const other = await secondTab(page);
  await expect(ui(other).photoRows).toHaveCount(2);
  await ui(other)
    .photoRows.filter({ hasText: 'one.png' })
    .getByRole('button')
    .first()
    .click();

  await resume(page);
  await page.getByRole('button', { name: 'Close one.png' }).click();
  await saved(page);

  await resume(other);
  await saved(other);
  await other.close();
  await page.reload();
  await expect(ui(page).tabs).toHaveText([
    'Start',
    'Samples',
    'one.png',
    'two.png',
  ]);
  await expect(page.getByRole('tab', { name: 'one.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await turnHistoryOff(page);
});
