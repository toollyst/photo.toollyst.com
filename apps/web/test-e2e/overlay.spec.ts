import type { Page } from '@playwright/test';

import {
  expect,
  openWithPicker,
  outputPixels,
  photo,
  solidPhoto,
  test,
  ui,
} from './fixtures';

const BLUE: [number, number, number] = [20, 90, 220];

/** A Position field's number, e.g. `left` → 76.8. */
const position = async (page: Page, name: string) =>
  Number(
    await ui(page)
      .settingsPanel.getByRole('spinbutton', { name: `Position ${name}` })
      .inputValue(),
  );

/** Waits until a Position field is close to `value`. */
const expectPosition = (page: Page, name: string, value: number) =>
  expect.poll(() => position(page, name)).toBeCloseTo(value, 0);

test.beforeEach(async ({ page }) => {
  await page.goto('/tools/add-logo');
  // The photo first, then its logo.
  await openWithPicker(page, [
    photo('photo.png', 320, 200),
    solidPhoto('logo.png', 40, 40, BLUE),
  ]);
});

test('a logo lands in the corner of the photo it was opened with', async ({
  page,
}) => {
  const { stepsPanel, canvas } = ui(page);
  await expect(stepsPanel).toContainText('Logo · 100%');
  await expect(
    canvas.getByRole('button', { name: /^Add Logo to Photo box/ }),
  ).toBeVisible();

  await stepsPanel.getByRole('button', { name: /^Output/ }).click();
  // The box's middle is the logo; the far side is still the photo.
  const [logo, photoPixel] = await outputPixels(page, [
    [0.83, 0.84],
    [0.1, 0.84],
  ]);
  expect(logo).toEqual(BLUE);
  expect(photoPixel).toEqual([220, 120, 60]);
});

test('the logo box takes the logo’s shape and moves, resizes and turns from the keyboard', async ({
  page,
}) => {
  const { canvas } = ui(page);
  const box = canvas.getByRole('button', { name: /^Add Logo to Photo box/ });
  // A square logo on a 320 × 200 photo: the 22% × 20% box shrinks to a
  // square, 40 px on each side, around the same middle.
  const drawn = await box.boundingBox();
  if (!drawn) throw new Error('no box');
  expect(Math.abs(drawn.width - drawn.height)).toBeLessThan(1.5);

  await box.focus();
  await page.keyboard.press('ArrowLeft');
  // Moving stores the square box: 12.5% wide, 1% further left.
  await expectPosition(page, 'width', 12.5);
  await expectPosition(page, 'left', 75.8);
  await page.keyboard.press('Shift+ArrowLeft');
  await expectPosition(page, 'left', 65.8);
  // Alt resizes in proportion.
  await page.keyboard.press('Alt+ArrowRight');
  await expectPosition(page, 'width', 13.5);
  await expectPosition(page, 'height', 21.6);
  await page.keyboard.press(']');
  await page.keyboard.press('Shift+[');
  await expectPosition(page, 'rotation', -14);
});

test('dragging the logo box moves it and snaps to the middle', async ({
  page,
}) => {
  const { canvas } = ui(page);
  const box = canvas.getByRole('button', { name: /^Add Logo to Photo box/ });
  const bounds = await box.boundingBox();
  const stage = await box.locator('xpath=..').boundingBox();
  if (!bounds || !stage) throw new Error('no box');
  const from = {
    x: bounds.x + bounds.width / 2,
    y: bounds.y + bounds.height / 2,
  };
  // Close to the middle of the photo: it snaps there.
  const to = {
    x: stage.x + stage.width / 2 + 3,
    y: stage.y + stage.height / 2 - 2,
  };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();

  // Centered: left = (100 − 12.5) / 2, top = (100 − 20) / 2.
  await expectPosition(page, 'left', 43.75);
  await expectPosition(page, 'top', 40);
});

test('a corner resizes the logo in proportion and the round handle turns it', async ({
  page,
}) => {
  const { canvas } = ui(page);
  const box = canvas.getByRole('button', { name: /^Add Logo to Photo box/ });
  const drag = async (
    from: { x: number; y: number },
    to: { x: number; y: number },
  ) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  };

  const start = await box.boundingBox();
  if (!start) throw new Error('no box');
  // Pull the top-left corner out, twice as far across as down.
  await drag(
    { x: start.x, y: start.y },
    { x: start.x - start.width, y: start.y - start.height / 2 },
  );
  // Both sides double: 12.5% × 20% becomes 25% × 40%.
  await expectPosition(page, 'width', 25);
  await expectPosition(page, 'height', 40);

  const grown = await box.boundingBox();
  if (!grown) throw new Error('no box');
  const center = {
    x: grown.x + grown.width / 2,
    y: grown.y + grown.height / 2,
  };
  // The round handle sits above the top edge; drag it to the right side.
  await drag(
    { x: center.x, y: grown.y - 30 },
    { x: center.x + grown.width, y: center.y + 3 },
  );
  // Close to a right angle, so it snaps to one.
  await expectPosition(page, 'rotation', 90);
});

test('the logo field lists only other photos', async ({ page }) => {
  const { settingsPanel } = ui(page);
  await expect(settingsPanel.getByText('This photo')).toHaveCount(0);
  await expect(
    settingsPanel.getByRole('combobox', { name: 'Logo', exact: true }),
  ).toHaveValue(/.+/);
});
