import { callTool, expect, openWithPicker, photo, test, ui } from './fixtures';

/* Duplicating and renaming a photo, from ⌘K and by an agent. */

const command = async (page: import('@playwright/test').Page, name: string) => {
  await page.keyboard.press('ControlOrMeta+k');
  await page.getByRole('option', { name }).click();
};

test('a duplicate keeps the layers and opens next to the original', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('beach.png')]);
  await callTool(
    page,
    'add_tool',
    { photoId: null, toolId: 'invert-colors', values: null },
    'auto',
  );
  const { photoRows, stepsPanel } = ui(page);
  await command(page, 'Duplicate photo');
  await expect(photoRows).toHaveCount(2);
  await expect(photoRows.nth(1)).toContainText('beach copy.png');
  await expect(stepsPanel.getByRole('listitem')).toHaveCount(2);
  await expect(photoRows.nth(1).locator('[aria-current="true"]')).toHaveCount(
    1,
  );
});

test('renaming names the row and the tab', async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [photo('beach.png')]);
  await command(page, 'Rename photo…');
  const dialog = page.getByRole('dialog', { name: 'Rename photo' });
  await expect(dialog.getByLabel('Name')).toHaveValue('beach.png');
  await dialog.getByLabel('Name').fill('Summer.png');
  await dialog.getByRole('button', { name: 'Rename' }).click();
  await expect(ui(page).photoRows).toContainText('Summer.png');
  await expect(ui(page).tabs.filter({ hasText: 'Summer.png' })).toHaveCount(1);
});

test('an agent duplicates and renames, and the person is told', async ({
  page,
}) => {
  await page.goto('/');
  await openWithPicker(page, [photo('beach.png')]);
  const copy = await callTool(page, 'duplicate_photo', { photoId: null });
  expect(copy.data.photoId).toEqual(expect.any(String));
  await expect(page.getByText('Test agent duplicated a photo')).toBeVisible();
  await callTool(page, 'rename_photo', {
    photoId: copy.data.photoId,
    name: 'Variant B.png',
  });
  await expect(
    ui(page).photoRows.filter({ hasText: 'Variant B.png' }),
  ).toHaveCount(1);
});
