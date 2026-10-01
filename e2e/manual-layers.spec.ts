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

/** Clicks a point of the canvas image, in 0–1 units of it. */
async function clickCanvas(page: Page, x: number, y: number) {
  const area = await page.getByTestId('canvas-picker').boundingBox();
  if (!area) throw new Error('nothing to pick on the canvas');
  await page.mouse.click(area.x + area.width * x, area.y + area.height * y);
}

test('clicking a layer on the canvas selects its step, topmost first', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  await addLayer(page, 'Text');
  const shapeRow = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: 'Rectangle' });
  const textRow = stepsPanel
    .getByRole('listitem')
    .filter({ hasText: 'Your text' });
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();

  // The rectangle spans 30–70%; the text sits in its middle, on top.
  await clickCanvas(page, 0.35, 0.33);
  await expect(shapeRow).toHaveAttribute('aria-current', 'true');
  await expect(
    settingsPanel.getByRole('heading', { name: 'Shape layer settings' }),
  ).toBeVisible();

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await clickCanvas(page, 0.5, 0.5);
  await expect(textRow).toHaveAttribute('aria-current', 'true');

  // A click on nothing keeps the selection.
  await shapeRow.getByRole('button').first().click();
  await clickCanvas(page, 0.05, 0.05);
  await expect(shapeRow).toHaveAttribute('aria-current', 'true');
});

/** RGB of the canvas picture at a point, in 0–1 units of it. */
function canvasPixel(page: Page, x: number, y: number) {
  return ui(page)
    .canvas.locator('canvas[role="img"]')
    .first()
    .evaluate(
      (element, [fx, fy]) => {
        const canvas = element as HTMLCanvasElement;
        const data = canvas
          .getContext('2d')
          ?.getImageData(
            Math.floor(canvas.width * fx),
            Math.floor(canvas.height * fy),
            1,
            1,
          ).data;
        return data ? [...data.slice(0, 3)] : null;
      },
      [x, y],
    );
}

test('a manual layer is edited over the whole picture, later layers included', async ({
  page,
}) => {
  const { stepsPanel, toolsPanel, canvas } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  await addLayer(page, 'Fill', 'Color');
  await expect(canvas.getByText('Recalculating')).toHaveCount(0, {
    timeout: 20_000,
  });

  // The fill on top still shows while the rectangle under it is edited.
  await stepsPanel.getByRole('button', { name: /^Shape Rectangle/ }).click();
  await expect(
    canvas.getByRole('button', { name: /^Shape box/ }),
  ).toBeVisible();
  await expect.poll(() => canvasPixel(page, 0.5, 0.5)).toEqual(FILL);

  // A tool (added after the rectangle, under the fill) shows its own result,
  // so you see what it did: the white rectangle, not the fill.
  await toolsPanel.getByRole('button', { name: 'Add Vignette' }).click();
  await expect
    .poll(async () => Math.min(...((await canvasPixel(page, 0.5, 0.5)) ?? [0])))
    .toBeGreaterThan(240);
});

test('a step that reframes the photo stops layers before it from being picked', async ({
  page,
}) => {
  const { stepsPanel, toolsPanel } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  await toolsPanel.getByRole('button', { name: 'Resize Image' }).click();
  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(page.getByTestId('canvas-picker')).toHaveCount(0);
});

test('a manual layer shows rulers, and a drag shows what it changes', async ({
  page,
}) => {
  const { stepsPanel, toolsPanel, canvas } = ui(page);
  await toolsPanel.getByRole('button', { name: 'Add Text to Photo' }).click();
  // A tool stays simple: no rulers.
  await expect(page.getByTestId('rulers')).toHaveCount(0);

  await addLayer(page, 'Shape', 'Rectangle');
  await expect(page.getByTestId('rulers')).toBeVisible();
  const box = canvas.getByRole('button', { name: /^Shape box/ });
  const bounds = await box.boundingBox();
  if (!bounds) throw new Error('no box');
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2 + 20, bounds.y + 30, {
    steps: 4,
  });
  await expect(canvas.getByText(/^X -?\d+ · Y -?\d+ px$/)).toBeVisible();
  await page.mouse.up();
  await expect(canvas.getByText(/^X -?\d+ · Y -?\d+ px$/)).toHaveCount(0);

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  await expect(page.getByTestId('rulers')).toHaveCount(0);
});

test('the Layers tab adds layers by click or drag, like tools', async ({
  page,
}) => {
  const { toolsPanel, stepsPanel, canvas } = ui(page);
  await toolsPanel.getByRole('tab', { name: /^Layers/ }).click();
  const layers = toolsPanel.getByRole('tabpanel');
  await expect(
    layers.getByRole('region', { name: 'Adjustment' }),
  ).toBeVisible();

  await layers.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(canvas.getByRole('button', { name: /^Text box/ })).toBeVisible();

  // Dragged above the text, an ellipse lands before it, as an ellipse.
  await layers
    .getByRole('button', { name: 'Ellipse', exact: true })
    .dragTo(stepsPanel.getByRole('button', { name: /^Text “Your text”/ }), {
      targetPosition: { x: 40, y: 2 },
    });
  const rows = stepsPanel.getByRole('listitem');
  await expect(rows.nth(1)).toContainText('Ellipse');
  await expect(rows.nth(2)).toContainText('Your text');
});

test('the Layers view lists the newest on top, with blend and opacity', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await addLayer(page, 'Text');
  const rows = stepsPanel.getByRole('listitem');
  await expect(rows.nth(0)).toContainText('Source');
  await expect(rows.nth(2)).toContainText('Your text');

  const view = stepsPanel.getByRole('button', {
    name: 'Layers: newest on top',
  });
  await view.click();
  await expect(view).toHaveAttribute('aria-pressed', 'true');
  // The add buttons sit on top, then the text, the fill, and the photo last.
  await expect(rows.nth(1)).toContainText('Your text');
  await expect(rows.nth(2)).toContainText('Color fill');
  await expect(rows.last()).toContainText('Source');

  // Blend and opacity belong to the selected layer you added.
  const blend = stepsPanel.getByRole('combobox', { name: 'Blend mode' });
  const opacity = stepsPanel.getByRole('spinbutton', { name: 'Opacity' });
  await stepsPanel.getByRole('button', { name: /^Source/ }).click();
  await expect(opacity).toBeDisabled();
  await stepsPanel.getByRole('button', { name: /^Color fill/ }).click();
  await expect(opacity).toBeEnabled();
  await expect(opacity).toHaveValue('100');
  await opacity.fill('50');
  await opacity.press('Enter');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Opacity', exact: true }),
  ).toHaveValue('50');
  await blend.selectOption('Multiply');
  await expect(
    settingsPanel.getByRole('combobox', { name: 'Blend mode' }),
  ).toHaveValue('multiply');
  // One undo per change, as from Settings.
  await blend.blur();
  await opacity.blur();
  await page.keyboard.press('ControlOrMeta+z');
  await expect(blend).toHaveValue('source-over');
  await expect(opacity).toHaveValue('50');

  // Dragged onto the top half of the text, the fill goes over it.
  await stepsPanel
    .getByRole('button', { name: /^Color fill/ })
    .dragTo(stepsPanel.getByRole('button', { name: /^Text “Your text”/ }), {
      targetPosition: { x: 40, y: 2 },
    });
  await expect(rows.nth(1)).toContainText('Color fill');
  await expect(rows.nth(2)).toContainText('Your text');

  // The view is remembered.
  await page.reload();
  await openWithPicker(page, [solidPhoto('again.png', 120, 80, PHOTO)]);
  await expect(
    stepsPanel.getByRole('button', { name: 'Layers: newest on top' }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('⌘K lists layers too', async ({ page }) => {
  const { stepsPanel } = ui(page);
  await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('rectangle layer');
  await expect(page.getByRole('option')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(
    stepsPanel.getByRole('button', { name: /^Shape Rectangle/ }),
  ).toBeVisible();
});

test('a slider setting is one slider: one thumb, one stop for Tab', async ({
  page,
}) => {
  await addLayer(page, 'Fill', 'Color');
  const opacity = section(page, 'Blend').locator('[data-slot="slider"]');
  await expect(opacity).toHaveCount(1);
  await expect(opacity.locator('[data-slot="slider-thumb"]')).toHaveCount(1);
});
