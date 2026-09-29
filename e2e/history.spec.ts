import { expect, openWithPicker, photo, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('history is off by default and explains where photos live', async ({
  page,
}) => {
  const { photosPanel, historyStatus } = ui(page);
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
  await photosPanel.getByRole('button', { name: 'History is off' }).hover();
  await expect(
    page.getByText('stay in memory and disappear when you close this tab'),
  ).toBeVisible();
});

test('turning history on saves open photos, survives a reload, and turning it off deletes them', async ({
  page,
}) => {
  const { photoRows, historyStatus } = ui(page);
  await openWithPicker(page, [photo('kept.png'), photo('also.png')]);

  await historyStatus.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Keep history in this browser?');
  await dialog.getByRole('button', { name: 'Turn on history' }).click();
  await expect(dialog).toBeHidden();
  await expect(historyStatus).toContainText('History on', {
    useInnerText: true,
  });
  await expect(photoRows.filter({ hasText: 'Saved' })).toHaveCount(2);

  await page.reload();
  await expect(photoRows).toHaveCount(2);
  await expect(photoRows.first()).toContainText('kept.png');
  await expect(historyStatus).toContainText('History on', {
    useInnerText: true,
  });
  // Restored photos come back without opening tabs.
  await expect(ui(page).tabs).toHaveCount(1);

  await historyStatus.click();
  await expect(page.getByRole('alertdialog')).toContainText(
    'Turn off history?',
  );
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });

  await page.reload();
  await expect(photoRows).toHaveCount(0);
});

test('the history dialog keeps its title while it closes', async ({ page }) => {
  const { historyStatus } = ui(page);
  await historyStatus.click();
  const title = page.getByRole('alertdialog').getByRole('heading');
  await expect(title).toHaveText('Keep history in this browser?');
  const titles = new Set<string>();
  const watch = setInterval(async () => {
    const text = await title.textContent().catch(() => null);
    if (text) titles.add(text);
  }, 10);
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  clearInterval(watch);
  expect([...titles].filter((t) => t.includes('Turn off'))).toEqual([]);
  // Leave the browser clean for other tests.
  await historyStatus.click();
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
});

test('removing a saved photo deletes it from the browser too', async ({
  page,
}) => {
  const { photoRows, historyStatus } = ui(page);
  await openWithPicker(page, [photo('temp.png')]);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(photoRows.filter({ hasText: 'Saved' })).toHaveCount(1);

  const row = photoRows.first();
  await row.hover();
  await row.getByRole('button', { name: 'Remove temp.png' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(photoRows).toHaveCount(0);
  // Saving is debounced; give it time to reach the browser storage.
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(historyStatus).toContainText('History on', {
    useInnerText: true,
  });
  await expect(photoRows).toHaveCount(0);
});
