import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  solidPhoto,
  stubCutoutModel,
  test,
  ui,
} from './fixtures';

const PHOTO: [number, number, number] = [220, 120, 60];
const FILL: [number, number, number] = [29, 78, 216];

async function addLayer(page: Page, ...path: string[]) {
  await ui(page).stepsPanel.getByRole('button', { name: 'Add layer' }).click();
  for (const name of path) {
    await page.getByRole('menuitem', { name, exact: true }).click();
  }
  await expect(page.getByRole('menu')).toHaveCount(0);
}

const section = (page: Page, name: string) =>
  ui(page).settingsPanel.getByRole('region', { name, exact: true });

async function setNumber(page: Page, name: string, value: number) {
  const input = ui(page).settingsPanel.getByRole('spinbutton', {
    name,
    exact: true,
  });
  await input.fill(String(value));
  await input.press('Tab');
}

const near = (actual: number[], expected: readonly number[], tolerance = 3) =>
  actual.every((value, i) => Math.abs(value - expected[i]) <= tolerance);

async function output(page: Page, points: [number, number][]) {
  await ui(page)
    .stepsPanel.getByRole('button', { name: /^Output/ })
    .click();
  return outputPixels(page, points);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await openWithPicker(page, [solidPhoto('photo.png', 320, 200, PHOTO)]);
});

test('a rectangle mask shows a layer only inside its frame, or outside when inverted', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  const mask = section(page, 'Mask');
  await mask.getByRole('combobox', { name: 'Mask' }).selectOption('Rectangle');
  await setNumber(page, 'Mask soft edge', 0);
  await expect(
    stepsPanel.getByRole('button', {
      name: /^Color fill #1d4ed8 · rectangle mask/,
    }),
  ).toBeVisible();
  // The frame starts in the middle half of the photo.
  await expect(
    mask.getByRole('spinbutton', { name: 'Mask frame left' }),
  ).toHaveValue('25');

  const inside: [number, number] = [0.5, 0.5];
  const outside: [number, number] = [0.1, 0.1];
  let [a, b] = await output(page, [inside, outside]);
  expect(near(a, FILL)).toBe(true);
  expect(near(b, PHOTO)).toBe(true);

  await stepsPanel.getByRole('button', { name: /^Color fill #/ }).click();
  await settingsPanel.getByRole('switch', { name: 'Invert mask' }).click();
  [a, b] = await output(page, [inside, outside]);
  expect(near(a, PHOTO)).toBe(true);
  expect(near(b, FILL)).toBe(true);
});

test('a mask and opacity together: half strength inside, untouched outside', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Ellipse');
  await setNumber(page, 'Mask soft edge', 0);
  await setNumber(page, 'Opacity', 50);
  const [inside, outside] = await output(page, [
    [0.5, 0.5],
    [0.02, 0.02],
  ]);
  const half = PHOTO.map((value, i) => (value + FILL[i]) / 2);
  expect(near(inside, half)).toBe(true);
  expect(near(outside, PHOTO)).toBe(true);
});

test('a linear gradient mask fades a layer out between its two points', async ({
  page,
}) => {
  const { stepsPanel, settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Linear gradient');
  // Points, not a soft edge: a gradient is soft already.
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Mask soft edge' }),
  ).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Gradient start top' }),
  ).toHaveValue('0');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Gradient end top' }),
  ).toHaveValue('50');

  const [top, middle, bottom] = await output(page, [
    [0.5, 0.01],
    [0.5, 0.25],
    [0.5, 0.8],
  ]);
  expect(near(top, FILL, 8)).toBe(true);
  expect(near(bottom, PHOTO)).toBe(true);
  // Halfway between the points, about half of each.
  middle.forEach((value, i) => {
    expect(Math.abs(value - (PHOTO[i] + FILL[i]) / 2)).toBeLessThan(20);
  });

  // Swap the ends: now the bottom of the gradient is full.
  await stepsPanel.getByRole('button', { name: /^Color fill #/ }).click();
  await setNumber(page, 'Gradient start top', 100);
  await setNumber(page, 'Gradient end top', 50);
  const [newTop, newBottom] = await output(page, [
    [0.5, 0.2],
    [0.5, 0.99],
  ]);
  expect(near(newTop, PHOTO)).toBe(true);
  expect(near(newBottom, FILL, 8)).toBe(true);
});

test('a layer with its own area keeps it, and gets no mask', async ({
  page,
}) => {
  await addLayer(page, 'Effect', 'Blur');
  await expect(section(page, 'Area')).toBeVisible();
  await expect(section(page, 'Mask')).toHaveCount(0);
});

test('a mask frame is dragged on the canvas, and arrow keys move it', async ({
  page,
}) => {
  const { settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Ellipse');
  const frame = canvas.getByRole('button', { name: /mask frame/ });
  await expect(frame).toBeVisible();
  const left = settingsPanel.getByRole('spinbutton', {
    name: 'Mask frame left',
  });

  await frame.focus();
  await page.keyboard.press('ArrowRight');
  await expect(left).toHaveValue('26');

  const bounds = await frame.boundingBox();
  if (!bounds) throw new Error('no frame');
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 - bounds.width,
    bounds.y + bounds.height / 2,
    { steps: 4 },
  );
  await page.mouse.up();
  // Dragged to the left edge, where it stops.
  await expect(left).toHaveValue('0');
});

test('gradient points are dragged on the canvas', async ({ page }) => {
  const { settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Adjustment', 'Highlights & shadows');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Linear gradient');
  const start = canvas.getByRole('button', { name: /full effect point/ });
  const end = canvas.getByRole('button', { name: /faded out point/ });
  await expect(start).toBeVisible();
  await expect(end).toBeVisible();

  await start.focus();
  await page.keyboard.press('Shift+ArrowDown');
  await expect(
    settingsPanel.getByRole('spinbutton', { name: 'Gradient start top' }),
  ).toHaveValue('10');

  const area = await page.getByTestId('line-handles').boundingBox();
  const grip = await end.boundingBox();
  if (!area || !grip) throw new Error('no handles');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x + area.width * 0.5, area.y + area.height * 0.9, {
    steps: 4,
  });
  await page.mouse.up();
  await expect
    .poll(async () =>
      Number(
        await settingsPanel
          .getByRole('spinbutton', { name: 'Gradient end top' })
          .inputValue(),
      ),
    )
    .toBeGreaterThan(85);
});

test('a layer with a box and a mask switches between them on the canvas', async ({
  page,
}) => {
  const { settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Shape', 'Rectangle');
  const box = canvas.getByRole('button', { name: /^Shape box/ });
  const frame = canvas.getByRole('button', { name: /mask frame/ });
  await expect(box).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit the mask' })).toHaveCount(
    0,
  );

  // A mask just chosen is what you shape next.
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Rectangle');
  await expect(frame).toBeVisible();
  await expect(box).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Edit the mask' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await toggle.click();
  await expect(box).toBeVisible();
  await expect(frame).toHaveCount(0);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

/** Drags across the brush area from one point to another, in 0–1 of the photo. */
async function paint(page: Page, from: [number, number], to: [number, number]) {
  const area = await page.getByTestId('brush-handles').boundingBox();
  if (!area) throw new Error('no brush');
  const x = (f: number) => area.x + area.width * f;
  const y = (f: number) => area.y + area.height * f;
  await page.mouse.move(x(from[0]), y(from[1]));
  await page.mouse.down();
  await page.mouse.move(x(to[0]), y(to[1]), { steps: 8 });
  await page.mouse.up();
}

test('a brush mask is painted and erased on the canvas, one undo per stroke', async ({
  page,
}) => {
  const { settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Brush');
  await setNumber(page, 'Mask soft edge', 0);
  const brush = page.getByTestId('brush-handles');
  await expect(brush).toBeVisible();
  await expect(settingsPanel.getByText('Nothing painted yet')).toBeVisible();

  // Nothing painted: the fill shows nowhere.
  expect(near((await layerOutput(page))[0], PHOTO)).toBe(true);

  await paint(page, [0.2, 0.5], [0.8, 0.5]);
  await expect(brush).toHaveAttribute('data-strokes', '1');
  await expect(
    settingsPanel.getByText('1 stroke', { exact: true }),
  ).toBeVisible();
  let [onStroke, away] = await layerOutput(page);
  expect(near(onStroke, FILL)).toBe(true);
  expect(near(away, PHOTO)).toBe(true);

  await canvas.getByRole('button', { name: 'Erase', exact: true }).click();
  await paint(page, [0.4, 0.5], [0.6, 0.5]);
  await expect(brush).toHaveAttribute('data-strokes', '2');
  [onStroke] = await layerOutput(page);
  expect(near(onStroke, PHOTO)).toBe(true);

  // One undo takes back only the erase stroke.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(brush).toHaveAttribute('data-strokes', '1');
  [onStroke] = await layerOutput(page);
  expect(near(onStroke, FILL)).toBe(true);

  await settingsPanel
    .getByRole('button', { name: 'Clear brush strokes' })
    .click();
  await expect(brush).toHaveAttribute('data-strokes', '0');
  await expect(settingsPanel.getByText('Nothing painted yet')).toBeVisible();
});

/** The output at the middle and near a corner; then the layer is selected again. */
async function layerOutput(page: Page) {
  const { stepsPanel } = ui(page);
  const layer = stepsPanel.getByRole('button', { name: /^Color fill #/ });
  const pixels = await output(page, [
    [0.5, 0.5],
    [0.1, 0.1],
  ]);
  await layer.click();
  return pixels;
}

test('a subject or background mask finds the subject with the model', async ({
  page,
}) => {
  // The stand-in model calls the left half of the photo the subject.
  await stubCutoutModel(page, { delay: 800 });
  const { stepsPanel, settingsPanel, canvas } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Subject');
  await expect(
    canvas
      .getByText(/Loading the background remover|Finding the subject/)
      .first(),
  ).toBeVisible();
  await setNumber(page, 'Mask soft edge', 0);
  await expect(
    stepsPanel.getByRole('button', {
      name: /^Color fill #1d4ed8 · subject mask/,
    }),
  ).toBeVisible();
  // A slow layer shows what it does instead of "Recalculating".
  await expect(
    canvas.getByText(/Loading the background remover|Finding the subject/),
  ).toHaveCount(0, { timeout: 10_000 });
  // Nothing to drag: the model draws the mask.
  await expect(page.getByRole('button', { name: /mask frame/ })).toHaveCount(0);

  let [left, right] = await output(page, [
    [0.1, 0.5],
    [0.9, 0.5],
  ]);
  expect(near(left, FILL)).toBe(true);
  expect(near(right, PHOTO)).toBe(true);

  await stepsPanel.getByRole('button', { name: /^Color fill #/ }).click();
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Background');
  [left, right] = await output(page, [
    [0.1, 0.5],
    [0.9, 0.5],
  ]);
  expect(near(left, PHOTO)).toBe(true);
  expect(near(right, FILL)).toBe(true);
});

/** Pixels of the canvas stage as shown on screen, at points in 0–1 of the photo. */
async function shownPixels(page: Page, points: [number, number][]) {
  const stage = page.getByTestId('mask-tint');
  const box = await stage.boundingBox();
  if (!box) throw new Error('no tint');
  const shot = (await page.screenshot({ clip: box })).toString('base64');
  return page.evaluate(
    async ([data, points]) => {
      const bitmap = await createImageBitmap(
        await (await fetch(`data:image/png;base64,${data}`)).blob(),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext('2d');
      if (!context) throw new Error('no canvas');
      context.drawImage(bitmap, 0, 0);
      return points.map(([x, y]) => [
        ...context
          .getImageData(
            Math.floor(bitmap.width * x),
            Math.floor(bitmap.height * y),
            1,
            1,
          )
          .data.slice(0, 3),
      ]);
    },
    [shot, points] as const,
  );
}

const differ = (a: number[], b: number[]) =>
  a.some((value, i) => Math.abs(value - b[i]) > 20);

test('Show the mask tints where a layer shows, following its frame and invert', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await addLayer(page, 'Adjustment', 'Highlights & shadows');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Rectangle');
  await setNumber(page, 'Mask soft edge', 0);
  const show = page.getByRole('button', { name: 'Show the mask' });
  // A frame shows its effect; the tint waits to be asked for.
  await expect(show).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('mask-tint')).toHaveCount(0);

  await show.click();
  await expect(show).toHaveAttribute('aria-pressed', 'true');
  let [inside, outside] = await shownPixels(page, [
    [0.5, 0.5],
    [0.1, 0.1],
  ]);
  expect(differ(inside, outside)).toBe(true);
  expect(near(outside, PHOTO, 12)).toBe(true);

  await settingsPanel.getByRole('switch', { name: 'Invert mask' }).click();
  await expect
    .poll(async () => {
      [inside, outside] = await shownPixels(page, [
        [0.5, 0.5],
        [0.1, 0.1],
      ]);
      return near(inside, PHOTO, 12) && differ(inside, outside);
    })
    .toBe(true);

  await show.click();
  await expect(page.getByTestId('mask-tint')).toHaveCount(0);
});

test('the brush tints what is painted, and keys change it: [ ] size, X erase', async ({
  page,
}) => {
  const { settingsPanel } = ui(page);
  await addLayer(page, 'Fill', 'Color');
  await settingsPanel
    .getByRole('combobox', { name: 'Mask' })
    .selectOption('Brush');
  // A brush needs to see what it painted: tinted from the start.
  await expect(page.getByTestId('mask-tint')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Show the mask' }),
  ).toHaveAttribute('aria-pressed', 'true');

  const bar = page.getByTestId('brush-bar');
  const size = bar.locator('input[type="range"]');
  await expect(size).toHaveValue('8');
  await page.getByTestId('brush-handles').hover();
  await page.keyboard.press(']');
  await page.keyboard.press(']');
  await expect(size).toHaveValue('10');
  await page.keyboard.press('[');
  await expect(size).toHaveValue('9');

  const erase = bar.getByRole('button', { name: 'Erase', exact: true });
  await expect(erase).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('x');
  await expect(erase).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('x');
  await expect(erase).toHaveAttribute('aria-pressed', 'false');

  // Typing in a setting doesn't reach the brush.
  const feather = settingsPanel.getByRole('spinbutton', {
    name: 'Mask soft edge',
  });
  await feather.focus();
  await page.keyboard.press(']');
  await expect(size).toHaveValue('9');
});
