import {
  expect,
  expectNoHorizontalOverflow,
  LONG_NAME,
  openWithPicker,
  photo,
  test,
  ui,
} from './fixtures';

const tab = (page: import('@playwright/test').Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Sections' })
    .getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('the bottom tabs show one view at a time', async ({ page }) => {
  const { photosPanel, stepsPanel, toolsPanel, settingsPanel, canvas } =
    ui(page);
  await expect(canvas).toBeVisible();
  await expect(photosPanel).toBeHidden();

  await tab(page, 'Photos').click();
  await expect(photosPanel).toBeVisible();
  await expect(stepsPanel).toBeVisible();
  await expect(canvas).toBeHidden();

  await tab(page, 'Tools').click();
  await expect(toolsPanel).toBeVisible();
  await expect(settingsPanel).toBeHidden();

  await tab(page, 'Properties').click();
  await expect(settingsPanel).toBeVisible();
  await expect(toolsPanel).toBeHidden();
});

test('nothing scrolls sideways, even with long names', async ({ page }) => {
  await expectNoHorizontalOverflow(page);
  await openWithPicker(page, [photo(LONG_NAME)]);
  await expectNoHorizontalOverflow(page);
  for (const name of ['Photos', 'Tools', 'Properties', 'Canvas']) {
    await tab(page, name).click();
    await expectNoHorizontalOverflow(page);
  }
});

test('the photo list takes its own height, up to 40%, and Layers the rest', async ({
  page,
}) => {
  const { photosPanel, stepsPanel, photoRows } = ui(page);
  await openWithPicker(page, [photo('one.png')]);
  await tab(page, 'Photos').click();
  await expect(photoRows).toHaveCount(1);
  const list = (await photosPanel.boundingBox())?.height ?? 0;
  const layers = (await stepsPanel.boundingBox())?.height ?? 0;
  // One row and the header: no empty half screen above Layers.
  expect(list).toBeLessThan(140);
  expect(layers).toBeGreaterThan(list * 2);

  await openWithPicker(
    page,
    Array.from({ length: 9 }, (_, i) => photo(`more-${i}.png`)),
    photosPanel.getByRole('button', { name: 'Open photo' }),
  );
  await tab(page, 'Photos').click();
  await expect(photoRows).toHaveCount(10);
  const view = page.viewportSize()?.height ?? 0;
  const capped = (await photosPanel.boundingBox())?.height ?? 0;
  expect(capped).toBeLessThan(view * 0.4);
  // The rest of the list scrolls; the last photo can be reached.
  await photoRows.last().scrollIntoViewIfNeeded();
  await expect(photoRows.last()).toBeInViewport();
});

test('opening a photo shows it on the canvas', async ({ page }) => {
  const { canvas } = ui(page);
  await openWithPicker(page, [photo('phone.png')]);
  await expect(canvas.getByRole('img', { name: /phone\.png/ })).toBeVisible();
  await tab(page, 'Photos').click();
  await expect(ui(page).photoRows).toHaveCount(1);
});

test('desktop layout shortcuts do nothing on phones', async ({ page }) => {
  await page.keyboard.press('ControlOrMeta+b');
  await tab(page, 'Photos').click();
  await expect(ui(page).photosPanel).toBeVisible();
});

test('a new step opens where it is edited: its box on the canvas, or its settings', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await openWithPicker(page, [photo('phone.png')]);
  const addLayer = async (...path: string[]) => {
    await tab(page, 'Photos').click();
    await stepsPanel.getByRole('button', { name: 'Add layer' }).click();
    for (const name of path) {
      await page.getByRole('menuitem', { name, exact: true }).click();
    }
  };

  await addLayer('Text');
  await expect(canvas.getByRole('button', { name: /^Text box/ })).toBeVisible();

  await addLayer('Adjustment', 'Levels');
  await expect(settingsPanel).toBeVisible();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Levels layer settings' }),
  ).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
