import { expect, openWithPicker, photo, test, ui } from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('history is off by default and explains where photos live', async ({
  page,
}) => {
  const { historyStatus } = ui(page);
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
  await historyStatus.hover();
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
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  // The status bar is the one place for it; photo rows stay plain.
  await expect(ui(page).photosPanel).not.toContainText('Saved');

  await page.reload();
  await expect(photoRows).toHaveCount(2);
  await expect(photoRows.first()).toContainText('kept.png');
  await expect(historyStatus).toContainText('History on', {
    useInnerText: true,
  });
  // The tabs that were open come back too.
  await expect(ui(page).tabs).toHaveText([
    'Start',
    'Samples',
    'kept.png',
    'also.png',
  ]);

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
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });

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

test('history keeps the workspace: open tabs, the active photo and each selection', async ({
  page,
}) => {
  const { photoRows, historyStatus, stepsPanel, tabs } = ui(page);
  await openWithPicker(page, [
    photo('one.png'),
    photo('two.png'),
    photo('three.png'),
  ]);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });

  // Rearrange after turning history on, so the later saves are tested too.
  await page.getByRole('tab', { name: 'two.png' }).hover();
  await page.getByRole('button', { name: 'Close two.png' }).click();
  await photoRows
    .filter({ hasText: 'one.png' })
    .getByRole('button')
    .first()
    .click();
  const source = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: 'Background' });
  await source.getByRole('button').first().click();
  await expect(source).toHaveAttribute('aria-current', 'true');
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  // Tab and selection changes save after a short pause.
  await page.waitForTimeout(1200);

  await page.reload();
  await expect(tabs).toHaveText(['Start', 'Samples', 'one.png', 'three.png']);
  await expect(page.getByRole('tab', { name: 'one.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(photoRows).toHaveText([/one\.png/, /two\.png/, /three\.png/]);
  await expect(
    stepsPanel.getByRole('listitem').filter({ hasText: 'Background' }),
  ).toHaveAttribute('aria-current', 'true');
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });

  // Turning history off forgets the workspace as well.
  await historyStatus.click();
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
  await page.reload();
  await expect(tabs).toHaveText(['Start', 'Samples']);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
});

test('a failed save shows in the status bar once, and selecting it tries again', async ({
  page,
}) => {
  const { historyStatus, toolsPanel } = ui(page);
  await openWithPicker(page, [photo('full.png')]);
  await historyStatus.click();
  await page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });

  // The browser refuses to write, as it does when storage is full.
  await page.evaluate(() => {
    const proto = FileSystemFileHandle.prototype as unknown as {
      createWritable: unknown;
      __createWritable: unknown;
    };
    proto.__createWritable = proto.createWritable;
    proto.createWritable = () =>
      Promise.reject(new DOMException('Full', 'QuotaExceededError'));
  });
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await expect(historyStatus).toHaveText('History on · Couldn’t save', {
    useInnerText: true,
  });
  await toolsPanel.getByRole('button', { name: 'Blur Image' }).click();
  await page.waitForTimeout(1200);
  await expect(page.getByText('Couldn’t save to this browser')).toHaveCount(1);

  await page.evaluate(() => {
    const proto = FileSystemFileHandle.prototype as unknown as {
      createWritable: unknown;
      __createWritable: unknown;
    };
    proto.createWritable = proto.__createWritable;
  });
  await historyStatus.click();
  await expect(historyStatus).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  await expect(page.getByRole('alertdialog')).toBeHidden();

  await historyStatus.click();
  await page.getByRole('button', { name: 'Delete and turn off' }).click();
  await expect(historyStatus).toHaveText('History off · memory only', {
    useInnerText: true,
  });
});
