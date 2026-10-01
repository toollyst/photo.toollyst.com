import {
  dragFiles,
  expect,
  openWithPicker,
  pasteFiles,
  photo,
  test,
  textFile,
  ui,
} from './fixtures';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the picker opens a photo into a new tab with its source and output', async ({
  page,
}) => {
  const { photoRows, tabs, stepsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('beach.png', 320, 200)]);

  await expect(photoRows).toHaveCount(1);
  await expect(photoRows.first()).toContainText('beach.png');
  await expect(photoRows.first()).toContainText('0 layers · 320×200');
  await expect(tabs.filter({ hasText: 'beach.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(canvas.getByRole('img', { name: /beach\.png/ })).toBeVisible();
  await expect(
    stepsPanel.getByRole('button', { name: /^Background/ }),
  ).toBeVisible();
  await expect(
    stepsPanel.getByRole('button', { name: /^Output/ }),
  ).toBeVisible();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Output' }),
  ).toBeVisible();
  await expect(settingsPanel).toContainText('320×200');
});

test('several photos open at once and the last one is active', async ({
  page,
}) => {
  const { photoRows, tabs } = ui(page);
  await openWithPicker(page, [
    photo('one.png'),
    photo('two.png'),
    photo('three.png'),
  ]);
  await expect(photoRows).toHaveCount(3);
  await expect(tabs).toHaveCount(5); // Start, Samples + 3
  await expect(tabs.filter({ hasText: 'three.png' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('files that are not photos are skipped with a message', async ({
  page,
}) => {
  const { photoRows } = ui(page);
  await openWithPicker(page, [textFile(), photo('ok.png')]);
  await expect(page.getByText('1 file skipped')).toBeVisible();
  await expect(photoRows).toHaveCount(1);
});

test('dropping on the start drop zone opens the photo once and clears the overlay', async ({
  page,
}) => {
  const { photoRows, dropOverlay } = ui(page);
  const zone = page.getByRole('region', { name: 'Open a photo' });
  await dragFiles(zone, [photo('dropped.png')], 'drop');
  await expect(photoRows).toHaveCount(1);
  await expect(dropOverlay).toHaveCount(0);
});

test('dropping on the canvas opens the photo and clears the overlay', async ({
  page,
}) => {
  const { photoRows, dropOverlay, canvas } = ui(page);
  await openWithPicker(page, [photo('first.png')]);
  await dragFiles(canvas, [photo('second.png')], 'drop');
  await expect(photoRows).toHaveCount(2);
  await expect(dropOverlay).toHaveCount(0);
});

test('the drop overlay shows while dragging and hides when the drag leaves', async ({
  page,
}) => {
  const { dropOverlay, canvas, photoRows } = ui(page);
  await openWithPicker(page, [photo()]);
  await dragFiles(canvas, [photo('x.png')], 'none');
  await expect(dropOverlay).toBeVisible();
  await canvas.evaluate((el) =>
    el.dispatchEvent(
      new DragEvent('dragleave', {
        bubbles: true,
        dataTransfer: new DataTransfer(),
      }),
    ),
  );
  // A dragleave with no files does not count; leaving with files does.
  await dragFiles(canvas, [photo('x.png')], 'leave');
  await page.evaluate(() => window.dispatchEvent(new DragEvent('dragend')));
  await expect(dropOverlay).toHaveCount(0);
  await expect(photoRows).toHaveCount(1);
});

test('a cancelled drag clears the overlay', async ({ page }) => {
  const { dropOverlay, canvas } = ui(page);
  await openWithPicker(page, [photo()]);
  await dragFiles(canvas, [photo('x.png')], 'cancel');
  await expect(dropOverlay).toHaveCount(0);
});

test('a drop elsewhere in the window clears the overlay', async ({ page }) => {
  const { dropOverlay, canvas } = ui(page);
  await openWithPicker(page, [photo()]);
  await dragFiles(canvas, [photo('x.png')], 'none');
  await expect(dropOverlay).toBeVisible();
  await page.evaluate(() =>
    document.body.dispatchEvent(
      new DragEvent('drop', {
        bubbles: true,
        dataTransfer: new DataTransfer(),
      }),
    ),
  );
  await expect(dropOverlay).toHaveCount(0);
});

test('pasting an image opens it', async ({ page }) => {
  const { photoRows } = ui(page);
  await pasteFiles(page, [photo('pasted.png')]);
  await expect(photoRows).toHaveCount(1);
  await expect(photoRows.first()).toContainText('pasted.png');
});

test('pasting text does nothing', async ({ page }) => {
  const { photoRows } = ui(page);
  await pasteFiles(page, [textFile()]);
  await page.waitForTimeout(300);
  await expect(photoRows).toHaveCount(0);
});
