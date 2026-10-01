import {
  expect,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('long file names stay inside every window', async ({ page }) => {
  const { stepsPanel } = ui(page);
  await openWithPicker(page, [
    photo(
      'Screenshot-from-the-family-trip-to-San-Francisco-Golden-Gate-Bridge-at-sunset-2026-09-29-final.png',
    ),
    photo(LONG_NAME),
  ]);
  await expectNoHorizontalOverflow(page);
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expectNoHorizontalOverflow(page);
});

test('selecting a photo in the list makes it active', async ({ page }) => {
  const { photoRows, tabs } = ui(page);
  await openWithPicker(page, [photo('a.png'), photo('b.png')]);
  await photoRows
    .filter({ hasText: 'a.png' })
    .getByRole('button', { name: /^a\.png/ })
    .click();
  await expect(tabs.filter({ hasText: 'a.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(
    photoRows
      .filter({ hasText: 'a.png' })
      .getByRole('button', { name: /^a\.png/ }),
  ).toHaveAttribute('aria-current', 'true');
});

test('closing a tab keeps the photo in the list and reopening restores the tab', async ({
  page,
}) => {
  const { photoRows, tabs } = ui(page);
  await openWithPicker(page, [photo('keep.png')]);
  await page.getByRole('button', { name: 'Close keep.png' }).click();
  await expect(tabs).toHaveCount(2); // Start and Samples
  await expect(page.getByRole('tab', { name: 'Start' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(photoRows).toHaveCount(1);
  await photoRows
    .first()
    .getByRole('button', { name: /^keep\.png/ })
    .click();
  await expect(tabs.filter({ hasText: 'keep.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('the Start tab and the logo return to the start page', async ({
  page,
}) => {
  await openWithPicker(page, [photo()]);
  await page.getByRole('tab', { name: 'Start' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: /photo\.png/ }).click();
  await page.getByRole('link', { name: /toollyst/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('removing a photo asks first and can be cancelled', async ({ page }) => {
  const { photoRows, tabs } = ui(page);
  await openWithPicker(page, [photo('gone.png'), photo('stays.png')]);
  const row = photoRows.filter({ hasText: 'gone.png' });
  await row.hover();
  await row.getByRole('button', { name: 'Remove gone.png' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Remove gone.png?');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(photoRows).toHaveCount(2);

  await row.hover();
  await row.getByRole('button', { name: 'Remove gone.png' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(photoRows).toHaveCount(1);
  await expect(tabs.filter({ hasText: 'gone.png' })).toHaveCount(0);
});

test('selecting source and output shows their facts in Properties', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await openWithPicker(page, [photo('facts.png', 640, 480)]);
  await stepsPanel.getByRole('button', { name: /^Background/ }).click();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Background' }),
  ).toBeVisible();
  await expect(settingsPanel).toContainText('facts.png');
  await expect(settingsPanel).toContainText('640×480');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Output' }),
  ).toBeVisible();
  await expect(settingsPanel).toContainText('0 of 0');
});

test('compare is off for a photo without steps and download is offered', async ({
  page,
}) => {
  await openWithPicker(page, [photo()]);
  await expect(
    page.getByRole('button', { name: 'Nothing comes before the source' }),
  ).toBeDisabled();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download output' }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('photo-output.png');
});
