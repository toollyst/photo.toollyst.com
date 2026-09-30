import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

/** Picks from the Steps window's Add layer menu, e.g. `Fill`, `Color`. */
async function addLayer(page: Page, ...path: string[]) {
  await ui(page).stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  for (const name of path) {
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  await expect(page.getByRole('menu')).toHaveCount(0);
}

const section = (page: Page, name: string) =>
  ui(page).settingsPanel.getByRole('region', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 320, 200, PHOTO)]);
});

test('a text layer is placed by hand, with every setting in sections', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Text');

  await expect(
    stepsPanel.getByRole('button', { name: /^Text “Your text”/ }),
  ).toBeVisible();
  await expect(
    settingsPanel.getByRole('heading', { name: 'Text layer settings' }),
  ).toBeVisible();
  await expect(settingsPanel.getByText('Layer', { exact: true })).toBeVisible();
  await expect(
    section(page, 'Content').getByRole('textbox', {
      name: 'Text',
      exact: true,
    }),
  ).toHaveValue('Your text');
  await expect(
    section(page, 'Placement').getByRole('spinbutton', { name: 'Box left' }),
  ).toBeVisible();
  await expect(
    section(page, 'Blend').getByRole('combobox', { name: 'Blend mode' }),
  ).toBeVisible();
  // It starts placed by hand: the box is on the canvas.
  await expect(canvas.getByRole('button', { name: /^Text box/ })).toBeVisible();
});

test('a color fill covers the photo, and its opacity and blend mix it in', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await expect(
    stepsPanel.getByRole('button', { name: /^Color fill #1d4ed8/ }),
  ).toBeVisible();
  // No box to drag: a fill covers everything.
  await expect(section(page, 'Placement')).toHaveCount(0);

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  expect(await outputPixels(page, [[0.5, 0.5]])).toEqual([FILL]);

  await stepsPanel.getByRole('button', { name: /^Color fill/ }).click();
  const opacity = settingsPanel.getByRole('spinbutton', {
    name: 'Opacity',
    exact: true,
  });
  await opacity.fill('50');
  await opacity.press('Tab');
  await expect(
    stepsPanel.getByRole('button', {
      name: /^Color fill #1d4ed8 · opacity 50%/,
    }),
  ).toBeVisible();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [half] = await outputPixels(page, [[0.5, 0.5]]);
  half.forEach((value, i) => {
    expect(value).toBeGreaterThan(Math.min(PHOTO[i], FILL[i]) - 2);
    expect(value).toBeLessThan(Math.max(PHOTO[i], FILL[i]) + 2);
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(3);
  });

  // Multiply at full strength darkens: never lighter than either color.
  await stepsPanel.getByRole('button', { name: /^Color fill/ }).click();
  await opacity.fill('100');
  await opacity.press('Tab');
  await settingsPanel
    .getByRole('combobox', { name: 'Blend mode' })
    .selectOption('Multiply');
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  const [multiplied] = await outputPixels(page, [[0.5, 0.5]]);
  multiplied.forEach((value, i) => {
    expect(
      Math.abs(value - Math.round((PHOTO[i] * FILL[i]) / 255)),
    ).toBeLessThan(3);
  });
});

test('a rectangle goes where its box is dragged', async ({ page }) => {
  const { stepsPanel, canvas } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  await expect(
    stepsPanel.getByRole('button', { name: /^Shape Rectangle/ }),
  ).toBeVisible();
  const box = canvas.getByRole('button', { name: /^Shape box/ });
  await box.focus();
  // From 30% in to 10% in, on both sides.
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowLeft');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+ArrowUp');

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  // The 40% box now spans 10–50% on each side; white fills it.
  expect(
    await outputPixels(page, [
      [0.12, 0.12],
      [0.48, 0.48],
      [0.6, 0.6],
    ]),
  ).toEqual([[255, 255, 255], [255, 255, 255], PHOTO]);
});

test('an adjustment layer says what it changes', async ({ page }) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Adjustment', 'Highlights & shadows');
  await expect(
    stepsPanel.getByRole('button', { name: /^Highlights & shadows No change/ }),
  ).toBeVisible();
  await expect(section(page, 'Adjustment')).toBeVisible();
  const shadows = settingsPanel.getByRole('spinbutton', {
    name: 'Shadows',
    exact: true,
  });
  await shadows.fill('40');
  await shadows.press('Tab');
  await expect(
    stepsPanel.getByRole('button', {
      name: /^Highlights & shadows shadows \+40/,
    }),
  ).toBeVisible();
});

test('an image layer places another open photo, and one undo removes it', async ({
  page,
}) => {
  const { stepsPanel, photoRows } = ui(page);
  const BLUE: [number, number, number] = [20, 90, 220];
  await openWithPicker(
    page,
    [solidPhoto('logo.png', 40, 40, BLUE)],
    ui(page).photosPanel.getByRole('button', { name: 'Open photo' }),
  );
  await photoRows.first().getByRole('button').first().click();

  await addLayer(page, 'Image');
  await expect(
    stepsPanel.getByRole('button', { name: /^Image Placed image/ }),
  ).toBeVisible();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  // A square logo, whole, in the middle of the 30% box.
  expect(
    await outputPixels(page, [
      [0.5, 0.5],
      [0.05, 0.05],
    ]),
  ).toEqual([BLUE, PHOTO]);

  await page.keyboard.press('ControlOrMeta+z');
  await expect(stepsPanel.getByRole('button', { name: /^Image/ })).toHaveCount(
    0,
  );
});
